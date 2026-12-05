import { NextResponse } from 'next/server';

export function GET() {
  return NextResponse.json({
    name: 'Shine Thit Shop Management',
    short_name: 'ST SMx',
    description: 'ဆိုင်စီမံခန့်ခွဲမှု စနစ်',
    start_url: '/',
    display: 'standalone',
    background_color: '#F9F6F0',
    theme_color: '#2D1B4E',
    orientation: 'portrait-primary',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  });
}
