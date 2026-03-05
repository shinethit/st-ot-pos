'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import { useAuth } from '@/hooks/use-auth';
import { getSettings, type AppSettings, DEFAULT_SETTINGS } from '@/lib/db';

const DIGITS = ['1','2','3','4','5','6','7','8','9','','0','⌫'];

export default function LoginScreen() {
  const { login } = useAuth();
  const [username, setUsername] = useState('admin');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    getSettings().then(s => setSettings(s));
  }, []);

  useEffect(() => {
    if (pin.length === 4 && !loading) doLogin(pin);
  }, [pin]);

  const doLogin = async (p: string) => {
    setError('');
    setLoading(true);
    const ok = await login(username.trim(), p);
    setLoading(false);
    if (!ok) { setError('အမည် သို့မဟုတ် PIN မှားသည်'); setPin(''); }
  };

  const tap = (d: string) => {
    if (loading) return;
    if (d === '⌫') { setPin(p => p.slice(0, -1)); setError(''); return; }
    if (d === '' || pin.length >= 4) return;
    setPin(p => p + d);
  };

  const shopName = settings.shopName || 'My Shop';
  const shopAddress = settings.shopAddress || '';
  const shopPhone = settings.shopPhone || '';
  const shopLogo = settings.shopLogo || '';

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4"
      style={{ background: 'var(--bg)' }}>

      {/* ── Shop Identity ── */}
      <div className="text-center mb-8">

        {/* Logo */}
        <div className="mb-4 flex items-center justify-center">
          {shopLogo ? (
            <div className="relative w-24 h-24 rounded-2xl overflow-hidden shadow-lg border"
              style={{ borderColor: 'var(--line)' }}>
              <Image src={shopLogo} alt={shopName} fill className="object-contain p-1" />
            </div>
          ) : (
            <div className="w-24 h-24 rounded-2xl flex items-center justify-center shadow-lg border"
              style={{ background: 'var(--gold-dim)', borderColor: 'var(--gold-border)' }}>
              <span className="font-display italic text-4xl font-black"
                style={{ color: 'var(--gold)' }}>
                {shopName[0]}
              </span>
            </div>
          )}
        </div>

        {/* Shop name */}
        <h1 className="font-display italic text-3xl mb-1" style={{ color: 'var(--ink)' }}>
          {shopName}
        </h1>

        {/* Address & phone */}
        {shopAddress && (
          <p className="text-xs font-bold mt-1" style={{ color: 'var(--ink2)' }}>
            {shopAddress}
          </p>
        )}
        {shopPhone && (
          <p className="text-xs font-mono mt-0.5" style={{ color: 'var(--ink-light)' }}>
            {shopPhone}
          </p>
        )}

        <div className="mt-3 mb-1 h-px w-16 mx-auto" style={{ background: 'var(--gold-border)' }} />

        <p className="text-[9px] uppercase tracking-widest font-bold" style={{ color: 'var(--ink-light)' }}>
          ဝင်ရောက်ရန်
        </p>
      </div>

      {/* ── Login Form ── */}
      <div className="w-full max-w-[280px] space-y-3">

        {/* Username */}
        <div className="rounded-2xl border p-4 shadow-sm"
          style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
          <label className="text-[9px] font-black uppercase tracking-widest mb-2 block"
            style={{ color: 'var(--gold)', opacity: 0.8 }}>
            ဝန်ထမ်းအမည်
          </label>
          <input
            type="text"
            value={username}
            onChange={e => { setUsername(e.target.value); setPin(''); setError(''); }}
            className="w-full rounded-xl py-2.5 px-4 text-sm font-bold focus:outline-none"
            style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }}
          />
        </div>

        {/* PIN */}
        <div className="rounded-2xl border p-5 shadow-sm"
          style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>

          {/* Dots */}
          <div className="flex justify-center gap-4 mb-5">
            {[0,1,2,3].map(i => (
              <div key={i} className="w-3.5 h-3.5 rounded-full transition-all duration-100"
                style={{
                  background: i < pin.length ? 'var(--ink)' : 'var(--line-strong)',
                  transform: i < pin.length ? 'scale(1.15)' : 'scale(1)',
                }} />
            ))}
          </div>

          {error && (
            <p className="text-xs text-red-500 font-bold text-center mb-3">{error}</p>
          )}
          {loading && (
            <p className="text-xs font-bold text-center mb-3 animate-pulse"
              style={{ color: 'var(--ink-light)' }}>
              စစ်ဆေးနေသည်...
            </p>
          )}

          {/* PIN Grid */}
          <div className="grid grid-cols-3 gap-2">
            {DIGITS.map((d, i) => (
              <button
                key={i}
                onClick={() => tap(d)}
                disabled={loading || d === ''}
                className={`h-12 rounded-xl font-black text-lg select-none transition-all active:scale-95 ${d === '' ? 'invisible' : ''}`}
                style={{
                  background: d === '⌫' ? 'var(--card2)' : 'var(--card2)',
                  color: d === '⌫' ? 'var(--ink-light)' : 'var(--ink)',
                  border: '1px solid var(--line)',
                }}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        {/* Enter button */}
        <button
          onClick={() => pin.length > 0 && doLogin(pin)}
          disabled={loading || pin.length === 0}
          className="w-full py-3.5 rounded-2xl font-black uppercase tracking-widest text-sm transition-all active:scale-95 disabled:opacity-30"
          style={{ background: 'var(--ink)', color: 'var(--gold-pale)' }}
        >
          {loading ? 'စစ်ဆေးနေသည်...' : 'ဝင်ရောက်မည်'}
        </button>

        <p className="text-center text-[9px] font-mono pt-1" style={{ opacity: 0.2 }}>
          ပထမဆုံးဖွင့်ပါက: admin / 1234
        </p>
      </div>

      {/* ── Footer branding ── */}
      <div className="mt-10 text-center">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg" style={{ background: "linear-gradient(135deg, rgba(107,33,168,0.85), rgba(88,28,135,0.9))", border: "1px solid rgba(197,168,112,0.3)", boxShadow: "0 1px 4px rgba(0,0,0,0.3)" }}><span className="text-[8px] font-black uppercase tracking-[0.15em] leading-none" style={{ color: "rgba(212,180,120,0.95)", letterSpacing: "0.12em" }}>Shine Thit</span><span className="w-px h-2.5 opacity-30" style={{ background: "rgba(212,180,120,0.6)" }} /><span className="text-[7px] font-bold uppercase tracking-widest leading-none" style={{ color: "rgba(212,180,120,0.7)" }}>Shop Mgmt</span></div>
      </div>
    </div>
  );
}