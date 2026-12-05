'use client';

import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';

function makeIconBlob(size: number, logoBase64?: string, shopName?: string): Promise<Blob> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#2D1B4E';
    ctx.fillRect(0, 0, size, size);

    if (logoBase64) {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(img.width, img.height);
        const sx = (img.width - s) / 2;
        const sy = (img.height - s) / 2;
        ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
        canvas.toBlob((b) => resolve(b!), 'image/png');
      };
      img.onerror = () => {
        // fallback to initials
        drawInitials(ctx, size, shopName);
        canvas.toBlob((b) => resolve(b!), 'image/png');
      };
      // Local bytes only: a Cloudinary URL must never be drawn into
      // the canvas (it would taint it and the icon would silently fail).
      // URL logos fall back to initials; the live effect below uses only
      // the static local icon file and never calls this helper.
      const src = logoBase64.startsWith('data:')
        ? logoBase64
        : (logoBase64.indexOf('http://') === 0 || logoBase64.indexOf('https://') === 0)
          ? ''
          : 'data:image/jpeg;base64,' + logoBase64;
      if (src) {
        img.src = src;
      } else {
        drawInitials(ctx, size, shopName);
        canvas.toBlob((b) => resolve(b!), 'image/png');
      }
    } else {
      drawInitials(ctx, size, shopName);
      canvas.toBlob((b) => resolve(b!), 'image/png');
    }
  });
}

function drawInitials(ctx: CanvasRenderingContext2D, size: number, shopName?: string) {
  const initials = (shopName ?? 'ST')
    .split(' ').map((w) => w[0] ?? '').join('').toUpperCase().slice(0, 2);
  ctx.fillStyle = '#C5A24A';
  ctx.font = `bold ${Math.floor(size * 0.38)}px Arial`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, size / 2, size / 2);
}

export default function PWAManifest() {
  const settings = useLiveQuery(() => db.settings.toCollection().first());

  useEffect(() => {
    if (settings === undefined) return;

    const shopName = settings?.shopName || 'Shine Thit Shop Management';
    const shortName = shopName.length > 12 ? shopName.slice(0, 12) : shopName;

    document.title = shopName;

    let appleMeta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    if (!appleMeta) {
      appleMeta = document.createElement('meta');
      appleMeta.name = 'apple-mobile-web-app-title';
      document.head.appendChild(appleMeta);
    }
    appleMeta.content = shortName;

    let appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!appleIcon) {
      appleIcon = document.createElement('link');
      appleIcon.rel = 'apple-touch-icon';
      document.head.appendChild(appleIcon);
    }
    appleIcon.href = '/icons/icon-192.png';
  }, [settings?.shopName, settings?.shopLogo]);

  return null; // renders nothing
}
