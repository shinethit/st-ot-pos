// Shop modules (v2.3 §2–§3): defaults, one-time detection, and the
// boot-gate entry point. Pure helpers plus one Dexie read/write;
// no UI imports, no settings-merge reads.
//
// Detection runs ONCE, at first boot after the upgrade, in the
// AppLayout gate before first render. It reads the RAW settings row
// (db.settings.toCollection().first()) — never the getSettings()
// merge, which would see the all-OFF defaults and re-run every boot,
// overwriting manual toggles. If the raw row already carries a
// 'modules' field, detection merges in any keys added by a
// later version (fees/courses in v2.4) without touching the
// existing toggles, and skips only when every key is present. On any failure it returns false so boot proceeds
// Core-only, and the next launch retries.
import { db, saveSettings, type ShopModules } from './db';

export const DEFAULT_MODULES: ShopModules = {
  service: false,
  units: false,
  recipe: false,
  tables: false,
  expiry: false,
  fees: false,
  courses: false,
};

// Minimal shape shared by sale and credit items for detection.
interface ItemProbe {
  productId?: string;
  recipeSnapshot?: readonly unknown[];
  modifiers?: readonly unknown[];
}

const itemIsService = (it: ItemProbe): boolean =>
  (it.productId ?? '').startsWith('svc_');

const itemHasRecipe = (it: ItemProbe): boolean =>
  (it.recipeSnapshot ?? []).length > 0 || (it.modifiers ?? []).length > 0;

async function detectService(): Promise<boolean> {
  const p = await db.products
    .filter(p => p.isService === true || (p.labourRatePerSqFt ?? 0) > 0)
    .first();
  if (p) return true;
  const s = await db.sales.filter(s => (s.items ?? []).some(itemIsService)).first();
  if (s) return true;
  const c = await db.credits.filter(c => (c.items ?? []).some(itemIsService)).first();
  return !!c;
}

async function detectUnits(): Promise<boolean> {
  // Existence probe only: decimal selling, a sell unit that differs
  // from the stock unit, a conversion factor, or a batch mode.
  // basePerSellUnit counts only when it is a usable factor (> 0).
  const p = await db.products
    .filter(p =>
      p.allowDecimal === true ||
      (p.sellUnit != null && p.sellUnit !== '' && p.sellUnit !== p.unit) ||
      (p.basePerSellUnit ?? 0) > 0 ||
      p.batchEnabled === true)
    .first();
  return !!p;
}

async function detectRecipe(): Promise<boolean> {
  const p = await db.products
    .filter(p => (p.recipe ?? []).length > 0 || (p.modifierGroups ?? []).length > 0)
    .first();
  if (p) return true;
  const s = await db.sales.filter(s => (s.items ?? []).some(itemHasRecipe)).first();
  if (s) return true;
  const c = await db.credits.filter(c => (c.items ?? []).some(itemHasRecipe)).first();
  return !!c;
}

async function detectTables(): Promise<boolean> {
  if ((await db.diningTables.count()) > 0) return true;
  const s = await db.sales
    .filter(s => s.tableId != null || (s.tableName ?? '') !== '' || (s.orderType ?? '') !== '')
    .first();
  return !!s;
}

async function detectExpiry(): Promise<boolean> {
  const p = await db.products.filter(p => !!p.expiryDate).first();
  return !!p;
}

export async function detectModules(): Promise<ShopModules> {
  const [service, units, recipe, tables, expiry] = await Promise.all([
    detectService(),
    detectUnits(),
    detectRecipe(),
    detectTables(),
    detectExpiry(),
  ]);
  return { service, units, recipe, tables, expiry, fees: false, courses: false };
}

// Module-level promise guard: StrictMode double-invokes the boot
// effect, so concurrent calls share one detection run.
let initPromise: Promise<boolean> | null = null;

export function ensureModulesInitialized(): Promise<boolean> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const raw = await db.settings.toCollection().first();
      if (raw && raw.modules && raw.modules.service !== undefined && raw.modules.units !== undefined && raw.modules.recipe !== undefined && raw.modules.tables !== undefined && raw.modules.expiry !== undefined && raw.modules.fees !== undefined && raw.modules.courses !== undefined) return true;
      if (raw && raw.modules) {
        // v2.3 row: keep every existing toggle exactly as the owner
        // set it; add only the two new keys, OFF. Each key keeps its
        // own stored value when present (never overwritten with OFF).
        const modules: ShopModules = {
          ...raw.modules,
          fees: raw.modules.fees ?? false,
          courses: raw.modules.courses ?? false,
        };
        await saveSettings({ modules });
        return true;
      }
      const modules = await detectModules();
      await saveSettings({ modules });
      return true;
    } catch {
      // Never block boot: Core-only this launch, retry next launch.
      initPromise = null;
      return false;
    }
  })();
  return initPromise;
}
