'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export const SHORTCUTS = [
  { key: 'F1', label: 'POS အရောင်း', path: '/pos' },
  { key: 'F2', label: 'ပစ္စည်းစာရင်း', path: '/inventory' },
  { key: 'F3', label: 'ခွဲခြမ်းစိတ်ဖြာ', path: '/analysis' },
  { key: 'F4', label: 'အကြွေးစာရင်း', path: '/credits' },
  { key: 'F5', label: 'ဝယ်သူများ', path: '/customers' },
  { key: 'F6', label: 'အသုံးစရိတ်', path: '/expenses' },
  { key: 'F7', label: 'Return/Refund', path: '/returns' },
  { key: 'F8', label: 'ဆက်တင်', path: '/settings' },
  { key: 'Ctrl+D', label: 'Dark Mode', path: null },
  { key: 'Ctrl+S', label: 'Sync', path: null },
];

interface Options {
  sync?: () => void;
  toggleDark?: () => void;
}

export function useKeyboardShortcuts({ sync, toggleDark }: Options = {}) {
  const router = useRouter();

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Skip when typing in inputs
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      // Ctrl+D → dark mode
      if (e.ctrlKey && e.key === 'd') {
        e.preventDefault();
        toggleDark?.();
        return;
      }

      // Ctrl+S → sync
      if (e.ctrlKey && e.key === 's') {
        e.preventDefault();
        sync?.();
        return;
      }

      // F1–F8 → navigate
      const shortcut = SHORTCUTS.find(s => s.key === e.key && s.path);
      if (shortcut?.path) {
        e.preventDefault();
        router.push(shortcut.path);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [router, sync, toggleDark]);
}
