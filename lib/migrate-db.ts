// One-time, local-only database move for v2.1.
//
// The Dexie database was renamed (see lib/db.ts: the constructor now
// opens the new name). Devices that ran a pre-2.1 build hold their
// data under the previous database name. This module copies that
// data into the new database exactly once, at first boot after the
// upgrade, before any app query runs (the call site is the AppLayout
// gate in components/AppLayout.tsx, which mounts no database user
// until this promise resolves).
//
// Safety rules:
//  - The old database is opened read-only at its existing version
//    (no version argument), so opening it triggers no upgrade.
//  - The copy writes through the normal Dexie instance (the new
//    database is created directly at the v9 schema; bulkPut runs in
//    ordinary read-write transactions, never inside a version
//    upgrade transaction).
//  - Per-table counts are verified before the old database is
//    deleted. Only then is the durable marker written.
//  - Any error leaves the old database fully intact and the app
//    still boots. A partially-filled new database is wiped and
//    re-copied from scratch on the next launch, but ONLY when its
//    contents are provably just a partial copy (every record matches
//    the old database). If the new database holds any record the old
//    database does not have — written by the user after an earlier
//    failed attempt — the copy is abandoned, the new database is
//    left untouched, the old database is left intact, and the marker
//    is written so the copy is never attempted again.
//  - A device with no old database skips silently; the marker is
//    written so the check runs once per device.

import { db } from './db';

// Literal name of the pre-2.1 database. This is the ONLY place the
// old name appears: it is the source name for the one-time copy.
const OLD_DB_NAME = 'OldTownPOS';
const NEW_DB_NAME = 'STShopMx';
const MARKER_KEY = 'st-pos:db-migrated-v1';

// Every table the pre-2.1 schema (version 8) declares, in schema
// order. The copy covers exactly the tables present in the old
// database; a table the old database lacks (older install) is
// skipped, and an unknown table aborts the copy.
const LEGACY_TABLES: string[] = [
  'products',
  'sales',
  'customers',
  'vouchers',
  'users',
  'syncLogs',
  'expenses',
  'authSessions',
  'credits',
  'creditPayments',
  'settings',
  'priceLogs',
  'suppliers',
  'purchaseOrders',
  'cashSessions',
  'assets',
  'assetRepairs',
];

function openOldDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OLD_DB_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('old database open blocked'));
  });
}

function deleteOldDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(OLD_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('old database delete blocked'));
  });
}

function readMarker(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(MARKER_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMarker(): void {
  try {
    window.localStorage.setItem(MARKER_KEY, '1');
  } catch {
    // A device that cannot persist the marker retries the copy on
    // the next launch; the copy itself is safe to repeat (see the
    // partial-copy check in runMigration).
  }
}

async function oldDatabaseExists(): Promise<boolean> {
  if (typeof indexedDB.databases === 'function') {
    try {
      const infos = await indexedDB.databases();
      if (infos.some((info) => info.name === OLD_DB_NAME)) return true;
      if (infos.length > 0) return false;
    } catch {
      // Fall through to the open-probe below.
    }
  }
  // Open-probe: opening a missing database creates an empty shell,
  // so detect zero stores, close, and remove the shell.
  const idb = await openOldDatabase();
  const empty = idb.objectStoreNames.length === 0;
  idb.close();
  if (empty) {
    await deleteOldDatabase().catch(() => {});
    return false;
  }
  return true;
}

async function readLegacyData(): Promise<Map<string, unknown[]>> {
  const idb = await openOldDatabase();
  try {
    const storeNames = Array.from(idb.objectStoreNames);
    for (const name of storeNames) {
      if (!LEGACY_TABLES.includes(name)) {
        throw new Error('unknown legacy table: ' + name);
      }
    }
    const data = new Map<string, unknown[]>();
    if (storeNames.length === 0) return data;
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(storeNames, 'readonly');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      for (const name of storeNames) {
        const req = tx.objectStore(name).getAll();
        req.onsuccess = () => {
          data.set(name, req.result as unknown[]);
        };
        req.onerror = () => reject(req.error);
      }
    });
    return data;
  } finally {
    idb.close();
  }
}

async function wipeNewLegacyTables(): Promise<void> {
  for (const name of LEGACY_TABLES) {
    try {
      await db.table(name).clear();
    } catch {
      // Best effort; a failed wipe leaves the old database intact
      // and the next launch retries the whole copy.
    }
  }
}

// True only when every record currently in the new database matches
// a record in the old database exactly (same key, same content).
// A partial copy passes; any user-written record fails the check.
async function newDbMatchesLegacy(legacy: Map<string, unknown[]>): Promise<boolean> {
  for (const name of LEGACY_TABLES) {
    const existing = await db.table(name).toArray();
    if (existing.length === 0) continue;
    const legacyById = new Map<unknown, unknown>();
    for (const rec of legacy.get(name) ?? []) {
      legacyById.set((rec as Record<string, unknown>).id, rec);
    }
    for (const rec of existing) {
      const orig = legacyById.get((rec as Record<string, unknown>).id);
      if (orig === undefined) return false;
      if (JSON.stringify(orig) !== JSON.stringify(rec)) return false;
    }
  }
  return true;
}

async function runMigration(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  if (db.name !== NEW_DB_NAME) return;
  if (readMarker()) return;
  const exists = await oldDatabaseExists();
  if (!exists) {
    // No old database on this device: nothing to copy. Record the
    // skip so later launches do not repeat the probe.
    writeMarker();
    return;
  }
  const legacy = await readLegacyData();
  let anyData = false;
  for (const name of LEGACY_TABLES) {
    if ((await db.table(name).count()) > 0) {
      anyData = true;
      break;
    }
  }
  if (anyData) {
    if (await newDbMatchesLegacy(legacy)) {
      // A previous attempt filled the new database partially (or
      // fully, without deleting the old one): wipe and copy from
      // scratch, never merge onto partial data.
      await wipeNewLegacyTables();
    } else {
      // The new database already holds live user data written after
      // an earlier failed attempt. Preserve it: never wipe, never
      // overwrite, leave the old database intact, and do not attempt
      // the copy again.
      writeMarker();
      return;
    }
  }
  for (const name of LEGACY_TABLES) {
    const records = legacy.get(name) ?? [];
    if (records.length === 0) continue;
    // bulkPut preserves each record's primary key: the objects read
    // with getAll carry their key property, and the v9 schema uses
    // the same key paths, so references between tables (for example
    // a sale line's productId) keep pointing at the same records.
    await db.table(name).bulkPut(records);
  }
  for (const name of LEGACY_TABLES) {
    const expected = (legacy.get(name) ?? []).length;
    const actual = await db.table(name).count();
    if (actual !== expected) {
      throw new Error('migration count mismatch for ' + name);
    }
  }
  await deleteOldDatabase();
  writeMarker();
}

let migrationPromise: Promise<void> | null = null;

export function migrateLegacyDatabase(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = runMigration().catch(() => {
      // Failure safety: the old database is untouched (nothing above
      // deletes it before the verified copy), and the app still
      // boots. The next launch retries; a partial copy left behind
      // is detected and wiped then, before re-copying.
    });
  }
  return migrationPromise;
}
