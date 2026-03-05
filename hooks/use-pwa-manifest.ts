'use client';

import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';

// Generates a square icon canvas from a base64 logo or shop name initials
function makeIconBlob(size: number, logoBase64?: string, shopName?: string): Promise<Blob> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Background
    ctx.fillStyle = '#2D1B4E';
    ctx.fillRect(0, 0, size, size);

    if (logoBase64) {
      const img = new Image();
      img.onload = () => {
        // Center-crop logo
        const s = Math.min(img.width, img.height);
        const sx = (img.width - s) / 2;
        const sy = (img.height - s) / 2;
        ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
        canvas.toBlob((b) => resolve(b!), 'image/png');
      };
      img.src = `data:image/png;base64,${logoBase64}`;
    } else {
      // Draw initials
      const initials = (shopName ?? 'ST')
        .split(' ')
        .map((w) => w[0] ?? '')
        .join('')
        .toUpperCase()
        .slice(0, 2);
      ctx.fillStyle = '#C5A24A';
      ctx.font = `bold ${size * 0.38}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, size / 2, size / 2);
      canvas.toBlob((b) => resolve(b!), 'image/png');
    }
  });
}

export function usePWAManifest() {
  const settings = useLiveQuery(() => db.settings.toCollection().first());

  useEffect(() => {
    if (settings === undefined) return; // still loading

    const shopName = settings?.shopName || 'Shine Thit POS';
    const shortName = shopName.length > 12 ? shopName.slice(0, 12) : shopName;
    const logoBase64 = settings?.shopLogo || undefined;

    async function applyManifest() {
      // Build icon blobs
      const [blob192, blob512] = await Promise.all([
        makeIconBlob(192, logoBase64, shopName),
        makeIconBlob(512, logoBase64, shopName),
      ]);

      const icon192url = URL.createObjectURL(blob192);
      const icon512url = URL.createObjectURL(blob512);

      const manifest = {
        name: shopName,
        short_name: shortName,
        description: 'ဆိုင်စီမံခန့်ခွဲမှု စနစ်',
        start_url: '/',
        display: 'standalone',
        background_color: '#F9F6F0',
        theme_color: '#2D1B4E',
        orientation: 'portrait-primary',
        icons: [
          { src: icon192url, sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: icon512url, sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      };

      const blob = new Blob([JSON.stringify(manifest)], {
        type: 'application/manifest+json',
      });
      const manifestUrl = URL.createObjectURL(blob);

      // Update or create <link rel="manifest">
      let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'manifest';
        document.head.appendChild(link);
      }
      link.href = manifestUrl;

      // Also update <title> and <meta name="apple-mobile-web-app-title">
      document.title = shopName;
      let appleMeta = document.querySelector<HTMLMetaElement>(
        'meta[name="apple-mobile-web-app-title"]'
      );
      if (!appleMeta) {
        appleMeta = document.createElement('meta');
        appleMeta.name = 'apple-mobile-web-app-title';
        document.head.appendChild(appleMeta);
      }
      appleMeta.content = shortName;

      // Apple touch icon
      let appleIcon = document.querySelector<HTMLLinkElement>(
        'link[rel="apple-touch-icon"]'
      );
      if (!appleIcon) {
        appleIcon = document.createElement('link');
        appleIcon.rel = 'apple-touch-icon';
        document.head.appendChild(appleIcon);
      }
      appleIcon.href = icon192url;
    }

    applyManifest();
  }, [settings?.shopName, settings?.shopLogo]);
}
