'use client';

import { useState, useEffect, useCallback, createContext, useContext, ReactNode } from 'react';
import React from 'react';
import { db, type AuthSession, getActiveSession, login as dbLogin, logout as dbLogout } from '@/lib/db';

// ── Seed default admin once ───────────────────────────────────
let adminSeeded = false;
async function ensureAdmin() {
  if (adminSeeded) return;
  adminSeeded = true;
  const count = await db.users.count();
  if (count === 0) {
    const { hashPin } = await import('@/lib/db');
    const pin = await hashPin('1234');
    await db.users.add({ username: 'admin', pin, role: 'admin', permissions: ['all'], createdAt: Date.now() });
  }
}

// ── Auth Context ──────────────────────────────────────────────
interface AuthContextValue {
  session: AuthSession | null | undefined;
  isLoading: boolean;
  login: (username: string, pin: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null | undefined>(undefined);

  useEffect(() => {
    ensureAdmin();
    getActiveSession().then(s => setSession(s ?? null));
  }, []);

  const login = useCallback(async (username: string, pin: string): Promise<boolean> => {
    const s = await dbLogin(username, pin);
    if (s) { setSession(s); return true; }
    return false;
  }, []);

  const logout = useCallback(async () => {
    await dbLogout();
    setSession(null);
  }, []);

  return React.createElement(
    AuthContext.Provider,
    { value: { session, isLoading: session === undefined, login, logout } },
    children
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}