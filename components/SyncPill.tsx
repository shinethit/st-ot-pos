'use client';

// Sync indicator pill (v2.5, section 5.7). Shows Synced / Syncing /
// Offline / error / not-signed-in states; tapping opens a read-only
// list of pending outbox entries (table, op, attempts, last error).
// A STALE_BASE entry means another device moved the stock first; it
// is kept visible and never auto-retried.
import React, { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { useAuth } from '@/hooks/use-auth';
import { getSyncState, subscribeSyncState, refreshSyncState, triggerSync, type SyncStateInfo } from '@/lib/sync';

export function SyncPill() {
  const { shop, shopState } = useAuth();
  const [info, setInfo] = useState<SyncStateInfo>(() => getSyncState());
  const [open, setOpen] = useState(false);
  const pending = useLiveQuery(() => db.syncQueue.orderBy('createdAt').toArray());

  useEffect(() => subscribeSyncState(() => setInfo(getSyncState())), []);
  useEffect(() => { void refreshSyncState(); }, [shopState]);

  let label = 'Not signed in';
  let dot = '#9ca3af';
  if (shop) {
    if (info.status === 'synced') { label = 'Synced'; dot = '#22c55e'; }
    else if (info.status === 'syncing') { label = info.pendingCount > 0 ? 'Syncing… (' + info.pendingCount + ')' : 'Syncing…'; dot = '#eab308'; }
    else if (info.status === 'offline') { label = 'Offline' + (info.pendingCount > 0 ? ' — ' + info.pendingCount + ' pending' : ''); dot = '#f97316'; }
    else if (info.status === 'error') { label = 'Sync error — rules not deployed?'; dot = '#ef4444'; }
    else if (info.status === 'local-only') { label = 'Local only'; dot = '#9ca3af'; }
    else { label = 'Synced'; dot = '#22c55e'; }
  }

  const entries = pending || [];
  return (
    <div className="relative">
      <button onClick={() => setOpen(v => !v)} title={label}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] font-black transition-colors"
        style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }}>
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: dot }} />
        {label}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-72 rounded-2xl p-4 shadow-2xl z-40" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-black text-xs" style={{ color: 'var(--ink)' }}>Pending uploads</span>
            <button onClick={() => { triggerSync(); void refreshSyncState(); }} className="text-[10px] font-black uppercase tracking-widest" style={{ color: 'var(--gold)' }}>Sync now</button>
          </div>
          {entries.length === 0 ? (
            <p className="text-[11px] font-bold opacity-50" style={{ color: 'var(--ink2)' }}>Nothing pending — all local changes are uploaded.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {entries.slice(0, 30).map(e => (
                <div key={e.id} className="text-[11px] font-bold leading-relaxed" style={{ color: 'var(--ink2)' }}>
                  <span style={{ color: 'var(--ink)' }}>{e.table}</span>
                  {' · '}{e.op}
                  {e.attempts > 0 ? ' · tries ' + e.attempts : ''}
                  {e.lastError ? (
                    <span style={{ color: e.lastError === 'STALE_BASE' ? '#eab308' : '#ef4444' }}>
                      {' · '}{e.lastError === 'STALE_BASE' ? 'STALE_BASE — another device moved this stock first; kept for review' : e.lastError}
                    </span>
                  ) : null}
                </div>
              ))}
              {entries.length > 30 && <p className="text-[10px] font-bold opacity-50">…and {entries.length - 30} more</p>}
            </div>
          )}
          {info.status === 'error' && (
            <p className="text-[11px] font-bold leading-relaxed mt-3" style={{ color: '#ef4444' }}>
              Firestore denied the write — the v2.5 rules may not be deployed yet. Local data is safe; deploy the rules (see the script output) and sync resumes.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function UploadBanner() {
  const { shop, shopState, uploadState, triggerUpload } = useAuth();
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!shop || shopState !== 'signed-in' || uploadState !== 'later' || hidden) return null;
  const online = typeof navigator === 'undefined' ? true : navigator.onLine;
  return (
    <div className="mx-0 mb-3 rounded-2xl p-3 flex items-center gap-3" style={{ background: 'rgba(197,162,74,0.12)', border: '1px solid rgba(197,162,74,0.35)' }}>
      <span className="flex-1 text-[11px] font-bold leading-relaxed" style={{ color: 'var(--ink)' }}>
        Local data has not been uploaded to Cloud yet.
      </span>
      <button
        onClick={async () => { setBusy(true); await triggerUpload(); setBusy(false); }}
        disabled={busy || !online}
        className="px-3 py-2 rounded-lg font-black text-[10px] uppercase tracking-widest disabled:opacity-40 shrink-0"
        style={{ background: 'var(--gold)', color: '#1a0a00' }}
      >
        {busy ? 'Uploading…' : online ? 'Upload now' : 'Offline'}
      </button>
      <button onClick={() => setHidden(true)} className="px-2 py-2 text-[10px] font-black shrink-0" style={{ color: 'var(--ink-light)' }}>Later</button>
    </div>
  );
}
