'use client';

import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'pos-dark-mode';

export function useDarkMode() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    // Only use system preference if user has NEVER toggled manually
    // Default: light mode (false) unless user explicitly saved 'true'
    const dark = stored === 'true';
    setIsDark(dark);
    document.documentElement.classList.toggle('dark', dark);
  }, []);

  const toggle = useCallback(() => {
    setIsDark(prev => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  return { isDark, toggle };
}
