'use client';

import React, { useState, useMemo } from 'react';
import { db, type CashSession, type CashMovement } from '@/lib/db';
import { printCashReport } from '@/lib/print';
import { useLiveQuery } from 'dexie-react-hooks';
import { format, startOfDay, endOfDay } from 'date-fns';
import { useAuth } from '@/hooks/use-auth';
import { Check, X, Printer, Lock, Unlock } from 'lucide-react';

function fmt(n: number) { return n.toLocaleString(); }

export default function CashPage() {
  const { session } = useAuth();
  const sessions = useLiveQuery(() => db.cashSessions.orderBy('openedAt').reverse().toArray());
  const sales = useLiveQuery(() => db.sales.toArray());
  const expenses = useLiveQuery(() => db.expenses.toArray());
  const credits = useLiveQuery(() => db.credits.toArray());
  const cashMovements = useLiveQuery(() => db.cashMovements.orderBy('createdAt').reverse().toArray());
  const movementLabel = (m: CashMovement) => m.type === 'refund' ? 'ပြန်အမ်းငွေ' : m.type === 'creditSettlement' ? 'ကြွေးပေးသွင်း' : m.type === 'cashIn' ? 'ငွေဝင်' : 'ငွေထွက်';
  const methodLabel = (m: string) => m === 'cash' ? 'ငွေသား' : m === 'kpay' ? 'KPay' : 'Card';
  const [openingCash, setOpeningCash] = useState('');
  const [closingCash, setClosingCash] = useState('');
  const [notes, setNotes] = useState('');
  const [showOpen, setShowOpen] = useState(false);
  const [showClose, setShowClose] = useState(false);

  const activeSession = useMemo(() => sessions?.find(s => !s.closedAt), [sessions]);

  // Calculate today's sales for active session
  const sessionStats = useMemo(() => {
    if (!activeSession || !sales) return null;
    const from = activeSession.openedAt;
    const to = Date.now();
    const daySales = sales.filter(s => s.createdAt >= from && s.createdAt <= to);
    const cashSales = daySales.filter(s => (s.paymentMethod as string) === 'cash').reduce((s, x) => s + x.total, 0);
    const kpaySales = daySales.filter(s => (s.paymentMethod as string) === 'kpay').reduce((s, x) => s + x.total, 0);
    const cardSales = daySales.filter(s => (s.paymentMethod as string) === 'card').reduce((s, x) => s + x.total, 0);
    const creditsTotal = (credits || []).filter(c => c.creditType === 'sale' && c.createdAt >= from && c.createdAt <= to).reduce((s, x) => s + x.total, 0);
    const totalSales = daySales.reduce((s, x) => s + x.total, 0);
    const dayExpenses = (expenses || []).filter(e => e.createdAt >= from && e.createdAt <= to)
      .reduce((s, e) => s + e.amount, 0);
    // v2.7 design section 4.2 (as amended by the C1 decision,
    // user 2026-12-06): movements use the sessionId capture ONLY —
    // never the createdAt window. Old sessions have no movements,
    // so output is identical for them. movementOut counts CASH
    // movements only: a KPay/card refund is not drawer money and
    // must not reduce expectedCash. movementIn is UNCHANGED: its
    // only writers are cash-gated credit settlements (no cashIn
    // writers exist), so no non-cash gap exists on that side.
    const movements = (cashMovements || []).filter(m => m.sessionId === activeSession.id);
    const movementIn = movements.filter(m => m.type === 'cashIn' || m.type === 'creditSettlement').reduce((s, m) => s + m.amount, 0);
    const movementOut = movements.filter(m => (m.type === 'refund' || m.type === 'cashOut') && m.method === 'cash').reduce((s, m) => s + m.amount, 0);
    const expectedCash = activeSession.openingCash + cashSales - dayExpenses + movementIn - movementOut;
    return { cashSales, kpaySales, cardSales, creditsTotal, totalSales, dayExpenses, expectedCash, movementIn, movementOut, count: daySales.length };
  }, [activeSession, sales, expenses, credits, cashMovements]);

  const openSession = async () => {
    if (!openingCash) return;
    if (activeSession) return;
    await db.cashSessions.add({
      openedBy: session?.username ?? 'unknown',
      openedAt: Date.now(),
      openingCash: parseFloat(openingCash) || 0,
    });
    setOpeningCash(''); setShowOpen(false);
  };

  const closeSession = async () => {
    if (!activeSession?.id || !sessionStats) return;
    await db.cashSessions.update(activeSession.id, {
      closedAt: Date.now(),
      closedBy: session?.username ?? 'unknown',
      closingCash: parseFloat(closingCash) || 0,
      expectedCash: sessionStats.expectedCash,
      notes: notes.trim(),
    });
    setClosingCash(''); setNotes(''); setShowClose(false);
  };

  const printReport = () => {
    if (!activeSession || !sessionStats) return;
    void printCashReport({ session: activeSession, stats: sessionStats, closingCashText: closingCash });
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display italic text-4xl mb-2" style={{ color: 'var(--ink)' }}>Cash Session</h1>
        <p className="text-xs font-bold uppercase tracking-widest" style={{ color: 'var(--gold)', opacity: 0.7 }}>တစ်ရက်ဖွင့်/ပိတ် ငွေစာရင်း</p>
      </div>

      {/* Active session status */}
      {activeSession ? (
        <div className="rounded-2xl border-2 p-5 space-y-4" style={{ borderColor: 'var(--gold)', background: 'var(--card)' }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-black text-sm" style={{ color: 'var(--ink)' }}>Session ဖွင့်နေဆဲ</span>
            </div>
            <span className="text-xs font-mono" style={{ color: 'var(--ink-light)' }}>
              {format(new Date(activeSession.openedAt), 'dd/MM/yy HH:mm')} — {activeSession.openedBy}
            </span>
          </div>

          {sessionStats && (
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'ဖွင့်ချိန်ငွေ', value: activeSession.openingCash, color: 'var(--ink)' },
                { label: 'ရောင်းအားစုစုပေါင်း', value: sessionStats.totalSales, color: 'var(--gold)' },
                { label: 'Cash ရောင်း', value: sessionStats.cashSales, color: 'var(--ink)' },
                { label: 'KPay ရောင်း', value: sessionStats.kpaySales, color: 'var(--ink)' },
                { label: 'Card ရောင်း', value: sessionStats.cardSales, color: 'var(--ink)' },
                { label: 'အကြွေးရောင်း', value: sessionStats.creditsTotal, color: '#f59e0b' },
                { label: 'ကုန်ကျစရိတ်', value: sessionStats.dayExpenses, color: '#ef4444' },
                { label: 'ငွေဝင် (Movement)', value: sessionStats.movementIn, color: '#059669' },
                { label: 'ငွေထွက် (Movement)', value: sessionStats.movementOut, color: '#ef4444' },
                { label: 'ရှိသင့်သော Cash', value: sessionStats.expectedCash, color: 'var(--gold)', bold: true },
                { label: 'ရောင်းကြိမ်', value: sessionStats.count, color: 'var(--ink)', unit: 'ကြိမ်' },
              ].map(s => (
                <div key={s.label} className="rounded-xl p-3" style={{ background: 'var(--card2)' }}>
                  <div className="text-[9px] uppercase font-black tracking-widest mb-1" style={{ color: 'var(--ink-light)' }}>{s.label}</div>
                  <div className={`font-mono font-black text-xl ${s.bold ? 'text-2xl' : ''}`} style={{ color: s.color }}>
                    {typeof s.value === 'number' ? s.value.toLocaleString() : s.value}
                    <span className="text-sm font-bold ml-1">{s.unit ?? 'Ks'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3">
            <button onClick={printReport}
              className="flex items-center gap-2 px-4 py-3 rounded-xl font-black text-xs uppercase tracking-widest border"
              style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
              <Printer size={14} /> Print
            </button>
            <button onClick={() => setShowClose(true)}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-black text-xs uppercase tracking-widest"
              style={{ background: 'var(--ink)', color: 'var(--gold-pale)' }}>
              <Lock size={14} /> Session ပိတ်မည်
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border-2 border-dashed p-8 text-center" style={{ borderColor: 'var(--line)' }}>
          <Unlock size={32} className="mx-auto mb-3 opacity-30" />
          <p className="font-display italic text-xl mb-1 opacity-40">Session မဖွင့်ရသေး</p>
          <p className="text-xs font-bold opacity-30 mb-4">တစ်ရက်ရောင်းဖို့ Session ဖွင့်ပါ</p>
          <button onClick={() => setShowOpen(true)}
            className="px-8 py-3 rounded-xl font-black text-sm uppercase tracking-widest"
            style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
            Session ဖွင့်မည်
          </button>
        </div>
      )}

      {/* Session movements (v2.7 section 4.2) + unassigned (section 4.3) */}
      {activeSession && (cashMovements || []).filter(m => m.sessionId === activeSession.id).length > 0 && (
        <div>
          <h2 className="font-display italic text-xl mb-3" style={{ color: 'var(--ink)' }}>Session ငွေလှုပ်ရှားမှုများ</h2>
          <div className="rounded-2xl border overflow-hidden" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            {(cashMovements || []).filter(m => m.sessionId === activeSession.id).map(m => (
              <div key={m.id} className="flex items-center justify-between px-4 py-3 border-b last:border-b-0" style={{ borderColor: 'var(--line)' }}>
                <div className="min-w-0">
                  <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{movementLabel(m)} · {methodLabel(m.method)}</div>
                  <div className="text-[10px] font-mono truncate" style={{ color: 'var(--ink-light)' }}>{format(new Date(m.createdAt), 'dd/MM HH:mm')} · {m.createdBy}{m.reason ? ' · ' + m.reason : ''}</div>
                </div>
                <div className={`font-mono font-black text-sm shrink-0 ${m.type === 'refund' || m.type === 'cashOut' ? 'text-red-500' : 'text-emerald-600'}`}>
                  {m.type === 'refund' || m.type === 'cashOut' ? '-' : '+'}{fmt(m.amount)} Ks
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {(cashMovements || []).filter(m => m.sessionId === undefined).length > 0 && (
        <div>
          <h2 className="font-display italic text-xl mb-3" style={{ color: 'var(--ink)' }}>Session မပါသော ငွေလှုပ်ရှားမှုများ</h2>
          <p className="text-[10px] font-bold opacity-50 mb-2">မည်သည့် Session ၏ expectedCash တွင်မှ မပါဝင်ပါ။ နောက်ဖွင့်သော Session ကလည်း မယူပါ။</p>
          <div className="rounded-2xl border overflow-hidden" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            {(cashMovements || []).filter(m => m.sessionId === undefined).map(m => (
              <div key={m.id} className="flex items-center justify-between px-4 py-3 border-b last:border-b-0" style={{ borderColor: 'var(--line)' }}>
                <div className="min-w-0">
                  <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{movementLabel(m)} · {methodLabel(m.method)}</div>
                  <div className="text-[10px] font-mono truncate" style={{ color: 'var(--ink-light)' }}>{format(new Date(m.createdAt), 'dd/MM HH:mm')} · {m.createdBy}{m.reason ? ' · ' + m.reason : ''}</div>
                </div>
                <div className={`font-mono font-black text-sm shrink-0 ${m.type === 'refund' || m.type === 'cashOut' ? 'text-red-500' : 'text-emerald-600'}`}>
                  {m.type === 'refund' || m.type === 'cashOut' ? '-' : '+'}{fmt(m.amount)} Ks
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Past sessions */}
      {(sessions || []).filter(s => s.closedAt).length > 0 && (
        <div>
          <h2 className="font-display italic text-xl mb-3" style={{ color: 'var(--ink)' }}>မှတ်တမ်းများ</h2>
          <div className="rounded-2xl border overflow-hidden" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            {(sessions || []).filter(s => s.closedAt).slice(0, 10).map(s => {
              const diff = (s.closingCash ?? 0) - (s.expectedCash ?? 0);
              return (
                <div key={s.id} className="flex items-center justify-between px-4 py-3 border-b last:border-b-0" style={{ borderColor: 'var(--line)' }}>
                  <div>
                    <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                      {format(new Date(s.openedAt), 'dd/MM/yy')} — {s.openedBy}
                    </div>
                    <div className="text-[10px] font-mono" style={{ color: 'var(--ink-light)' }}>
                      {format(new Date(s.openedAt), 'HH:mm')} → {s.closedAt ? format(new Date(s.closedAt), 'HH:mm') : '—'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-black text-sm" style={{ color: 'var(--ink)' }}>
                      ဖွင့်: {fmt(s.openingCash)} Ks
                    </div>
                    {s.closingCash !== undefined && (
                      <div className={`text-xs font-black ${diff >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                        {diff >= 0 ? '+' : ''}{fmt(diff)} Ks
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Open session modal */}
      {showOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowOpen(false)} />
          <div className="relative rounded-3xl p-6 w-80 border shadow-2xl" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <h3 className="font-display italic text-xl mb-4" style={{ color: 'var(--ink)' }}>Session ဖွင့်မည်</h3>
            <label className="text-[9px] uppercase font-black tracking-widest mb-1.5 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ဖွင့်ချိန်ငွေ (Ks)</label>
            <input type="number" value={openingCash} onChange={e => setOpeningCash(e.target.value)} autoFocus placeholder="0"
              className="w-full rounded-xl p-3 font-mono font-black text-2xl focus:outline-none mb-4"
              style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
            <div className="flex gap-3">
              <button onClick={() => setShowOpen(false)} className="flex-1 py-3 rounded-xl font-black text-xs uppercase border" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>မလုပ်တော့</button>
              <button onClick={openSession} className="flex-1 py-3 rounded-xl font-black text-xs uppercase" style={{ background: 'var(--gold)', color: 'var(--ink)' }}>ဖွင့်မည်</button>
            </div>
          </div>
        </div>
      )}

      {/* Close session modal */}
      {showClose && sessionStats && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowClose(false)} />
          <div className="relative rounded-3xl p-6 w-80 border shadow-2xl" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <h3 className="font-display italic text-xl mb-4" style={{ color: 'var(--ink)' }}>Session ပိတ်မည်</h3>
            <div className="rounded-xl p-3 mb-4" style={{ background: 'var(--card2)' }}>
              <div className="flex justify-between text-sm font-bold mb-1">
                <span style={{ color: 'var(--ink-light)' }}>ရှိသင့်သော Cash</span>
                <span className="font-mono" style={{ color: 'var(--gold)' }}>{fmt(sessionStats.expectedCash)} Ks</span>
              </div>
            </div>
            <label className="text-[9px] uppercase font-black tracking-widest mb-1.5 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>စစ်ဆေးတွေ့သည့် Cash (Ks)</label>
            <input type="number" value={closingCash} onChange={e => setClosingCash(e.target.value)} autoFocus placeholder="0"
              className="w-full rounded-xl p-3 font-mono font-black text-2xl focus:outline-none mb-2"
              style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
            {closingCash && (
              <div className={`text-sm font-black text-center mb-3 ${(parseFloat(closingCash)||0) >= sessionStats.expectedCash ? 'text-emerald-600' : 'text-red-500'}`}>
                {(parseFloat(closingCash)||0) >= sessionStats.expectedCash ? '+' : ''}
                {fmt((parseFloat(closingCash)||0) - sessionStats.expectedCash)} Ks
              </div>
            )}
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="မှတ်စု (optional)"
              className="w-full rounded-xl p-2.5 text-sm focus:outline-none mb-4"
              style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
            <div className="flex gap-3">
              <button onClick={() => setShowClose(false)} className="flex-1 py-3 rounded-xl font-black text-xs uppercase border" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>မလုပ်တော့</button>
              <button onClick={closeSession} className="flex-1 py-3 rounded-xl font-black text-xs uppercase" style={{ background: 'var(--ink)', color: 'var(--gold-pale)' }}>ပိတ်မည်</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}