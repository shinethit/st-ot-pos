// Shared stock helpers for v2.1: one rounding rule and one deduction
// expansion shared by checkout, returns restore, and quotation
// conversion, so the three paths cannot drift. These are pure
// functions: they make no database calls. Callers pass a product
// lookup and apply the returned needs inside their own transaction.
import type { Product, SaleItem } from './db';

export const roundQty = (x: number): number => Math.round((x + Number.EPSILON) * 1000) / 1000;

export const formatQty = (x: number): string => { const r = roundQty(x); return Number.isInteger(r) ? String(r) : String(r).replace(/\.?0+$/, ''); };

export const round2 = (x: number): number => Math.round((x + Number.EPSILON) * 100) / 100;

// True when the product carries a non-empty recipe (a dish). Also
// imported by the POS page for its stock/quantity treatment.
export const hasRecipe = (p: Product): boolean => !!(p.recipe && p.recipe.length > 0);

export interface StockNeed { productId: string; amount: number; label: string; dishName?: string; }

export function expandDeductions(items: SaleItem[], getProduct: (id: string) => Product | undefined): StockNeed[] {
  const ingredientRaw = new Map<string, { amount: number; label: string; dishName: string }>();
  const ownStock = new Map<string, { amount: number; label: string }>();
  for (const item of items) {
    if (item.productId.startsWith('svc_')) continue;
    const realId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
    const product = getProduct(realId);
    if (product && product.isService) continue;
    // R2: the SNAPSHOT governs. A line with a non-empty recipeSnapshot
    // expands that snapshot regardless of the live product's current
    // recipe (or of whether the product still exists). A line with an
    // empty/missing snapshot takes the own-stock path (pre-2.1 sales
    // never deducted ingredients, so their lines have no snapshot).
    const snapshot = item.recipeSnapshot;
    if (snapshot && snapshot.length > 0) {
      for (const line of snapshot) {
        const ingredient = getProduct(line.ingredientId);
        const ingredientName = ingredient ? ingredient.name : line.ingredientId;
        const raw = item.quantity * line.qtyPerServing;
        const existing = ingredientRaw.get(line.ingredientId);
        if (existing) {
          existing.amount += raw;
        } else {
          ingredientRaw.set(line.ingredientId, { amount: raw, label: `${item.name} — ${ingredientName}`, dishName: item.name });
        }
      }
      continue;
    }
    const label = product ? product.name : item.name;
    if (item.isBatch) {
      const amount = item.quantity * (item.batchSize ?? 1);
      const existing = ownStock.get(realId);
      if (existing) existing.amount += amount;
      else ownStock.set(realId, { amount, label });
    } else {
      // R2 conversion rule (same as sellFactor in POS): the factor
      // applies ONLY when sellUnit is set AND differs from unit AND
      // basePerSellUnit > 0, else 1.
      const factor = product && product.sellUnit && product.sellUnit !== product.unit && (product.basePerSellUnit ?? 0) > 0 ? product.basePerSellUnit! : 1;
      const amount = item.quantity * factor;
      const existing = ownStock.get(realId);
      if (existing) existing.amount += amount;
      else ownStock.set(realId, { amount, label });
    }
  }
  const needs: StockNeed[] = [];
  ownStock.forEach((need, productId) => {
    const amount = roundQty(need.amount);
    if (amount > 0) needs.push({ productId, amount, label: need.label });
  });
  ingredientRaw.forEach((need, productId) => {
    const amount = roundQty(need.amount);
    if (amount > 0) needs.push({ productId, amount, label: need.label, dishName: need.dishName });
  });
  return needs;
}
