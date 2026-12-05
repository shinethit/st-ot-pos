import type { Metadata } from 'next';
import { Noto_Serif, JetBrains_Mono, Playfair_Display } from 'next/font/google';
import './globals.css';
import AppLayout from '@/components/AppLayout';
import UpdateChecker from '@/components/UpdateChecker';

// Body font — Noto Serif for latin, Pyidaungsu for Myanmar (loaded via CSS)
const notoSerif = Noto_Serif({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const mono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

const display = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Shine Thit Shop Management',
  description: 'ဆိုင်စီမံခန့်ခွဲမှု စနစ် — Offline-first, cloud sync ချိတ်ဆက်နိုင်သည်။',
  manifest: '/api/manifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'ST SMx',
  },
  other: {
    'mobile-web-app-capable': 'yes',
    'theme-color': '#2D1B4E',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="my" className={`${notoSerif.variable} ${mono.variable} ${display.variable}`}>
      <body
        className="antialiased"
        style={{ backgroundColor: 'var(--bg)', color: 'var(--ink)' }}
        suppressHydrationWarning
      >
        <AppLayout>
          {children}
        </AppLayout>
        <UpdateChecker />
      </body>
    </html>
  );
}