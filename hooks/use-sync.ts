'use client';

import { useState, useEffect, useCallback } from 'react';
import { db, getSettings } from '@/lib/db';

export function useSync() {
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    db.syncLogs.orderBy('lastSync').last().then(log => {
      if (log) setLastSync(log.lastSync);
    });
  }, []);

  const sync = useCallback(async () => {
    if (isSyncing) return;

    // Read URL from DB settings (not env) — supports UI-editable URL
    const settings = await getSettings();
    const syncUrl = settings.syncUrl || process.env.NEXT_PUBLIC_SYNC_URL;

    if (!syncUrl) {
      setSyncError('Sync URL မသတ်မှတ်ရသေးပါ — Settings တွင် ထည့်ပါ');
      return;
    }

    setSyncError(null);
    setIsSyncing(true);

    try {
      const unsyncedSales = await db.sales.where('synced').equals(0).toArray();

      if (unsyncedSales.length > 0) {
        const response = await fetch(syncUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_sales',
            shopId: settings.shopId,
            shopName: settings.shopName,
            data: unsyncedSales,
          }),
        });

        if (!response.ok) throw new Error(`Server ${response.status}`);
        const result = await response.json();
        if (result.status !== 'success') throw new Error(result.message || 'Sync failed');

        const ids = unsyncedSales.map(s => s.id!).filter(Boolean);
        await db.sales.bulkUpdate(ids.map(id => ({ key: id, changes: { synced: 1 } })));
      }

      const now = Date.now();
      await db.syncLogs.add({ lastSync: now, status: 'success' });
      setLastSync(now);
    } catch (error) {
      const msg = String(error);
      setSyncError(msg);
      await db.syncLogs.add({ lastSync: Date.now(), status: 'error', message: msg });
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing]);

  return { sync, isSyncing, lastSync, syncError };
}
