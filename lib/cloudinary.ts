'use client';

// Cloudinary photo storage (v2.5, section 6). No npm package: a
// direct fetch POST to the upload endpoint with an unsigned preset.
// Base64 bytes are ALWAYS kept locally as the offline fallback; the
// URL is written only after a successful upload response. A failed
// upload never fails a save.
import { db } from '@/lib/db';
import { getCurrentShopUid } from '@/lib/sync';

export function getCloudinaryConfig(): { cloudName: string; preset: string } {
  return {
    cloudName: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '',
    preset: process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || '',
  };
}

export function isCloudinaryConfigured(): boolean {
  const c = getCloudinaryConfig();
  return c.cloudName !== '' && c.preset !== '';
}

// Downscales a data URL so the longest side is at most maxSide,
// re-encoded as JPEG at the given quality. Returns the input
// unchanged when it is not a data URL or the image cannot load.
export async function downscaleDataUrl(dataUrl: string, maxSide: number, quality: number): Promise<string> {
  if (dataUrl.indexOf('data:') !== 0) return dataUrl;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('image load failed'));
    im.src = dataUrl;
  });
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  if (scale >= 1) {
    if (dataUrl.indexOf('data:image/jpeg') === 0) return dataUrl;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

// Display rule (section 6.4): prefer the Cloudinary URL, fall back to
// the local base64 bytes. Callers pass the base64 as-is; this helper
// never re-encodes stored rows.
export function photoSrc(url: string | undefined | null, fallback: string | undefined | null): string {
  if (url) return url;
  if (fallback) return fallback;
  return '';
}

async function shopUidForUpload(): Promise<string> {
  try {
    const settings = await db.settings.toCollection().first();
    if (settings?.cloudShopId) return settings.cloudShopId;
  } catch { /* fall through */ }
  return getCurrentShopUid() || '';
}

interface UploadResult { secureUrl: string; publicId: string; }

async function uploadToCloudinary(dataUrl: string, folder: string): Promise<UploadResult> {
  const cfg = getCloudinaryConfig();
  if (!cfg.cloudName || !cfg.preset) throw new Error('Cloudinary is not configured');
  const endpoint = 'https://api.cloudinary.com/v1_1/' + cfg.cloudName + '/image/upload';
  const form = new FormData();
  form.append('file', dataUrl);
  form.append('upload_preset', cfg.preset);
  form.append('folder', folder);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(endpoint, { method: 'POST', body: form, signal: controller.signal });
    if (!res.ok) throw new Error('Cloudinary upload failed: ' + res.status);
    const json = (await res.json()) as Record<string, unknown>;
    const secureUrl = json.secure_url;
    const publicId = json.public_id;
    if (typeof secureUrl !== 'string' || typeof publicId !== 'string') throw new Error('Cloudinary response missing url');
    return { secureUrl, publicId };
  } finally {
    clearTimeout(timer);
  }
}

// Fire-and-forget upload for one business row. The URL and public id
// are written only after a successful response; on failure the
// pending marker stays and the migration job retries. The Dexie
// update goes through the sync hooks, so the URL syncs to devices.
export async function schedulePhotoUpload(
  table: 'products' | 'vouchers' | 'assets', uid: string, dataUrl: string
): Promise<void> {
  if (!dataUrl || !isCloudinaryConfigured()) return;
  try {
    const t = (db as unknown as Record<string, { toArray: () => Promise<Array<Record<string, unknown>>>; update: (k: unknown, v: Record<string, unknown>) => Promise<number> }>)[table];
    if (!t) return;
    const rows = await t.toArray();
    const row = rows.find(r => r.uid === uid);
    if (!row || row.id == null) return;
    const urlKey = table === 'vouchers' ? 'photoUrl' : 'imageUrl';
    const publicKey = table === 'vouchers' ? 'photoPublicId' : 'imagePublicId';
    const pendingKey = table === 'vouchers' ? 'photoPending' : 'imagePending';
    if (row[urlKey] && !row[pendingKey]) return;
    const shopUid = await shopUidForUpload();
    const folder = 'st-shopmx/' + shopUid + '/' + table;
    const result = await uploadToCloudinary(dataUrl, folder);
    await t.update(row.id, { [urlKey]: result.secureUrl, [publicKey]: result.publicId, [pendingKey]: false, updatedAt: Date.now() });
  } catch { /* pending marker stays; migration retries */ }
}

const SETTINGS_PHOTO_FIELDS: Record<string, { url: string; pub: string; pending: string; bytes: string }> = {
  shopLogo: { url: 'shopLogoUrl', pub: 'shopLogoPublicId', pending: 'shopLogoPending', bytes: 'shopLogo' },
  kpayQrImage: { url: 'kpayQrImageUrl', pub: 'kpayQrPublicId', pending: 'kpayQrPending', bytes: 'kpayQrImage' },
};

// Settings photos: an empty data URL clears the photo (URL + pending
// cleared with it); a new photo uploads in the background.
export async function schedulePhotoUploadForSettings(
  field: 'shopLogo' | 'kpayQrImage', dataUrl: string
): Promise<void> {
  const keys = SETTINGS_PHOTO_FIELDS[field];
  try {
    const settings = await db.settings.toCollection().first();
    if (!settings?.id) return;
    if (!dataUrl) {
      await db.settings.update(settings.id, { [keys.url]: '', [keys.pub]: undefined, [keys.pending]: false });
      return;
    }
    if (!isCloudinaryConfigured()) return;
    const shopUid = await shopUidForUpload();
    const result = await uploadToCloudinary(dataUrl, 'st-shopmx/' + shopUid + '/settings');
    await db.settings.update(settings.id, { [keys.url]: result.secureUrl, [keys.pub]: result.publicId, [keys.pending]: false });
  } catch { /* pending marker stays; migration retries */ }
}

export interface MigrationProgress { done: number; total: number; paused: boolean; }

// Background migration (section 6.2): settings first, then one row
// at a time, resumable and idempotent. Pauses when offline and picks
// up on the next run; rows already uploaded are skipped.
export async function runPhotoMigration(
  onProgress?: (p: MigrationProgress) => void
): Promise<MigrationProgress> {
  const progress: MigrationProgress = { done: 0, total: 0, paused: false };
  if (!isCloudinaryConfigured()) return progress;
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    progress.paused = true;
    return progress;
  }
  const jobs: Array<{ table: 'settings' | 'products' | 'vouchers' | 'assets'; uid: string; dataUrl: string; field?: 'shopLogo' | 'kpayQrImage' }> = [];
  try {
    const settings = await db.settings.toCollection().first();
    if (settings) {
      if (settings.shopLogo && (!settings.shopLogoUrl || settings.shopLogoPending)) {
        jobs.push({ table: 'settings', uid: 'settings', dataUrl: settings.shopLogo, field: 'shopLogo' });
      }
      if (settings.kpayQrImage && (!settings.kpayQrImageUrl || settings.kpayQrPending)) {
        jobs.push({ table: 'settings', uid: 'settings', dataUrl: settings.kpayQrImage, field: 'kpayQrImage' });
      }
    }
    const products = await db.products.toArray();
    for (const p of products) {
      if (p.imageBase64 && (!p.imageUrl || p.imagePending) && p.uid) {
        jobs.push({ table: 'products', uid: p.uid, dataUrl: p.imageBase64 });
      }
    }
    const vouchers = await db.vouchers.toArray();
    for (const v of vouchers) {
      if (v.photoBase64 && (!v.photoUrl || v.photoPending) && v.uid) {
        jobs.push({ table: 'vouchers', uid: v.uid, dataUrl: v.photoBase64 });
      }
    }
    const assets = await db.assets.toArray();
    for (const a of assets) {
      if (a.imageBase64 && (!a.imageUrl || a.imagePending) && a.uid) {
        jobs.push({ table: 'assets', uid: a.uid, dataUrl: a.imageBase64.indexOf('data:') === 0 ? a.imageBase64 : 'data:image/jpeg;base64,' + a.imageBase64 });
      }
    }
  } catch {
    return progress;
  }
  progress.total = jobs.length;
  if (onProgress) onProgress({ ...progress });
  for (const job of jobs) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      progress.paused = true;
      break;
    }
    try {
      // Section 6.2(4): downscale before upload. The job's dataUrl
      // already carries the data: prefix (assets were prefixed when
      // the job list was built); on any downscale failure the original
      // bytes are uploaded instead. Assets rows are already at most
      // 600px, so the call is a safe no-op for them.
      let uploadDataUrl = job.dataUrl;
      try { uploadDataUrl = await downscaleDataUrl(job.dataUrl, 1200, 0.8); } catch { /* fall back to the original bytes */ }
      if (job.table === 'settings' && job.field) {
        await schedulePhotoUploadForSettings(job.field, uploadDataUrl);
      } else if (job.table !== 'settings') {
        await schedulePhotoUpload(job.table, job.uid, uploadDataUrl);
      }
    } catch { /* per-row failure: the row stays pending for next run */ }
    progress.done += 1;
    if (onProgress) onProgress({ ...progress });
  }
  return progress;
}

let migrationRunning = false;
export function startPhotoMigrationIfNeeded(_shopUid: string): Promise<MigrationProgress> {
  void _shopUid;
  if (migrationRunning || !isCloudinaryConfigured()) {
    return Promise.resolve({ done: 0, total: 0, paused: !isCloudinaryConfigured() });
  }
  migrationRunning = true;
  return runPhotoMigration().finally(() => { migrationRunning = false; });
}
