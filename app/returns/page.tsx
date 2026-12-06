'use client';

import React, { useState, useMemo } from 'react';
import { db, type Sale, type SaleItem, type Product } from '@/lib/db';
import { printSaleReprint } from '@/lib/print';
import { roundQty, formatQty, expandDeductions } from '@/lib/stock';
import { DEFAULT_MODULES } from '@/lib/modules';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import { RotateCcw, Search, X, AlertTriangle, CheckCircle, Trash2, Printer } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

export default function ReturnsPage() {
  const { session } = useAuth();
  const canDeleteSales = session?.role === 'admin' || (session?.permissions ?? []).includes('delete_sales');
  const [search, setSearch] = useState('');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [returnItems, setReturnItems] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [restockItems, setRestockItems] = useState(true);
  const [done, setDone] = useState(false);
  const [refundAmount, setRefundAmount] = useState(0);

  const allProducts = useLiveQuery(() => db.products.toArray());

  const settings = useLiveQuery(() => db.settings.toCollection().first());
  const modules = settings?.modules ?? DEFAULT_MODULES;

  // Line identity (v2.1 §C.2): plain lines keep lineKey == productId,
  // so pre-2.1 records stay valid; modified lines use the stored lineKey.
  const lineKeyOf = (item: SaleItem): string => item.lineKey ?? item.productId;

  const recentSales = useLiveQuery(() =>
    db.sales.where('createdAt').aboveOrEqual(Date.now() - 30 * 24 * 60 * 60 * 1000).reverse().toArray()
  );

  const allReturns = useLiveQuery(() =>
    db.sales.filter(s => (s as Sale & { isReturn?: boolean }).isReturn === true).toArray()
  );

  const filteredSales = useMemo(() => {
    const sales = (recentSales || []).filter(s => !(s as Sale & { isReturn?: boolean }).isReturn);
    if (!search) return sales;
    const s = search.toLowerCase();
    return sales.filter(sale =>
      String(sale.id ?? '').toLowerCase().includes(s) ||
      sale.createdBy?.toLowerCase().includes(s) ||
      sale.items.some(i => i.name.toLowerCase().includes(s))
    );
  }, [recentSales, search]);

  const openReturn = (sale: Sale) => {
    setSelectedSale(sale);
    const defaults: Record<string, number> = {};
    sale.items.forEach(i => { defaults[lineKeyOf(i)] = Math.max(0, i.quantity - ((sale.returnedItems ?? {})[lineKeyOf(i)] || 0)); });
    setReturnItems(defaults);
    setReturnReason('');
    setDone(false);
    setRefundAmount(sale.total);
  };

  const closeModal = () => {
    setSelectedSale(null);
    setDone(false);
    setReturnItems({});
    setReturnReason('');
    setRefundAmount(0);
  };

  const calcRefund = (items: Record<string, number>) => {
    if (!selectedSale) return 0;
    const ratio = selectedSale.items.reduce((s, item) => {
      return s + ((item.price - item.discountAmount) * (items[lineKeyOf(item)] || 0));
    }, 0);
    const discountRatio = selectedSale.subtotal > 0 ? selectedSale.total / selectedSale.subtotal : 1;
    return Math.round(ratio * discountRatio);
  };

  const updateReturnQty = (lineKey: string, qty: number) => {
    const original = selectedSale?.items.find(i => lineKeyOf(i) === lineKey);
    const already = (selectedSale?.returnedItems ?? {})[lineKey] || 0;
    const remaining = Math.max(0, (original?.quantity || 0) - already);
    const next = { ...returnItems, [lineKey]: Math.min(remaining, Math.max(0, modules.units ? roundQty(qty) : Math.floor(qty))) };
    setReturnItems(next);
    setRefundAmount(calcRefund(next));
  };

  // မှားရောင်းမိတာ — ဘောင်ချာ လုံးဝဖျက်မည်
  const handleDeleteSale = async (sale: Sale) => {
    if (!confirm(`ဘောင်ချာကို လုံးဝဖျက်မည်လား?\n${sale.total.toLocaleString()} MMK — Stock နှင့် ပါဝင်ပစ္စည်း ပြန်တိုးပေးမည်။ Return တွင် ပါဝင်ပစ္စည်း ပြန်မတိုးပါ။`)) return;
    // Delete restores BOTH own stock and recipe ingredients (§B.8
    // asymmetry: a partial return does NOT restore ingredients).
    // Lines with a recipeSnapshot expand the snapshot; lines without
    // one (pre-2.1 sales) take the own-stock path.
    const needs = expandDeductions(sale.items, (id: string) => allProducts?.find((p: Product) => p.id === id));
    for (const need of needs) {
      const p = await db.products.get(need.productId);
      if (p && !p.isService) { await db.products.update(need.productId, { stock: roundQty(p.stock + need.amount) }); try { const m = await import('@/lib/sync'); await m.recordStockDelta(need.productId, need.amount, p.stock); } catch { /* absolute-value outbox entry already queued */ } }
    }
    if (sale.customerId) {
      const cust = await db.customers.get(sale.customerId);
      if (cust) await db.customers.update(sale.customerId, {
        points: Math.max(0, cust.points - (sale.pointsEarned || 0)),
        totalSpent: Math.max(0, cust.totalSpent - sale.total),
      });
    }
    await db.sales.delete(sale.id!);
  };

  const handleReturn = async () => {
    if (!selectedSale?.id) return;
    // Cap each line at the not-yet-returned quantity, keyed by lineKey.
    const cappedReturnItems: Record<string, number> = {};
    selectedSale.items.forEach(i => {
      const already = (selectedSale.returnedItems ?? {})[lineKeyOf(i)] || 0;
      cappedReturnItems[lineKeyOf(i)] = Math.min(returnItems[lineKeyOf(i)] || 0, Math.max(0, i.quantity - already));
    });
    const totalQty = Object.values(cappedReturnItems).reduce((s, q) => s + q, 0);
    if (totalQty === 0) return alert('ပြန်ပေးသည့် ပစ္စည်း မရွေးရသေးပါ');
    const cappedRefund = calcRefund(cappedReturnItems);

    const returnSaleItems = selectedSale.items
      .filter(i => (cappedReturnItems[lineKeyOf(i)] || 0) > 0)
      .map(i => ({ ...i, quantity: cappedReturnItems[lineKeyOf(i)] }));

    await db.sales.add({
      ...selectedSale, uid: undefined, id: undefined, returnedItems: undefined, updatedAt: Date.now(),
      items: returnSaleItems,
      total: -cappedRefund, subtotal: -cappedRefund,
      discountAmount: 0, discountValue: 0, pointsEarned: 0, pointsRedeemed: 0,
      createdAt: Date.now(), synced: 0,
      createdBy: session?.username ?? 'unknown',
      isReturn: true, returnReason, originalSaleId: selectedSale.id,
    } as Sale & { isReturn: boolean; returnReason: string; originalSaleId: string });

    const mergedReturnedItems: Record<string, number> = { ...(selectedSale.returnedItems ?? {}) };
    selectedSale.items.forEach(i => {
      mergedReturnedItems[lineKeyOf(i)] = ((selectedSale.returnedItems ?? {})[lineKeyOf(i)] || 0) + (cappedReturnItems[lineKeyOf(i)] || 0);
    });
    await db.sales.update(selectedSale.id, { returnedItems: mergedReturnedItems });

    if (restockItems) {
      // No ingredient restore on a partial return (§B.8): lines with a
      // recipeSnapshot are skipped entirely; only own-stock lines
      // restock, with the §G.2 conversion factor and roundQty.
      for (const item of returnSaleItems) {
        if (item.productId.startsWith('svc_')) continue;
        if ((item.recipeSnapshot ?? []).length > 0) continue;
        const realProductId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
        const p = await db.products.get(realProductId);
        if (!p || p.isService) continue;
        const factor = item.isBatch
          ? (item.batchSize ?? 1)
          : (p.sellUnit && p.sellUnit !== p.unit && (p.basePerSellUnit ?? 0) > 0 ? p.basePerSellUnit! : 1);
        await db.products.update(realProductId, { updatedAt: Date.now(), stock: roundQty(p.stock + item.quantity * factor) });
        try { const m = await import('@/lib/sync'); await m.recordStockDelta(realProductId, item.quantity * factor, p.stock); } catch { /* absolute-value outbox entry already queued */ }
      }
    }

    if (selectedSale.customerId) {
      const cust = await db.customers.get(selectedSale.customerId);
      if (cust) {
        const pointsToDeduct = selectedSale.total > 0
          ? Math.round((selectedSale.pointsEarned || 0) * cappedRefund / selectedSale.total)
          : 0;
        await db.customers.update(selectedSale.customerId, {
          points: Math.max(0, cust.points - Math.min(pointsToDeduct, cust.points)),
          totalSpent: Math.max(0, cust.totalSpent - cappedRefund),
        });
      }
    }

    setDone(true);
    setTimeout(() => closeModal(), 2000); // auto-close after 2s
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display italic text-3xl md:text-4xl mb-1" style={{ color: 'var(--ink)' }}>Return / Refund</h1>
        <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: 'var(--gold)', opacity: 0.6 }}>ပစ္စည်းပြန်လာမှု မှတ်တမ်း</p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl border shadow-sm" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
          <div className="text-[9px] font-black uppercase tracking-widest mb-2" style={{ color: 'var(--ink-light)' }}>ဤလ Return</div>
          <div className="font-mono font-black text-2xl" style={{ color: 'var(--ink)' }}>{allReturns?.length || 0}</div>
          <div className="text-[9px] font-bold mt-0.5" style={{ color: 'var(--ink-light)' }}>ကြိမ်</div>
        </div>
        <div className="p-5 rounded-2xl border border-red-100 shadow-sm" style={{ background: 'var(--card)' }}>
          <div className="text-[9px] font-black uppercase tracking-widest text-red-400 mb-2">Return ပမာဏ</div>
          <div className="font-mono font-black text-2xl text-red-600">
            {Math.abs(allReturns?.reduce((s, r) => s + r.total, 0) || 0).toLocaleString()}
          </div>
          <div className="text-[9px] font-bold mt-0.5" style={{ color: 'var(--ink-light)' }}>MMK</div>
        </div>
      </div>

      <div>
        <div className="text-[9px] font-black uppercase tracking-widest mb-3" style={{ color: 'var(--ink-light)' }}>
          ဘောင်ချာ ရှာဖွေပါ (နောက်ဆုံး ၃၀ ရက်)
        </div>
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2" size={16} style={{ color: 'var(--ink-light)' }} />
          <input type="text" placeholder="ID, ဝန်ထမ်းအမည်, ပစ္စည်းအမည်..."
            className="w-full rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none shadow-sm"
            style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        <div className="space-y-2 max-h-[50vh] overflow-y-auto">
          {filteredSales.length === 0 && (
            <div className="py-12 text-center font-display italic text-xl" style={{ opacity: 0.2 }}>ဘောင်ချာ မတွေ့ပါ</div>
          )}
          {filteredSales.map(sale => (
            <div key={sale.id} className="rounded-2xl border p-4 flex items-center gap-3 shadow-sm group"
              style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-mono text-[10px]" style={{ color: 'var(--ink-light)' }}>
                    {String(sale.id ?? '').slice(-8) || format(sale.createdAt, 'HHmmss')}
                  </span>
                  <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded"
                    style={{ background: 'var(--gold-dim)', color: 'var(--gold)' }}>
                    {sale.createdBy}
                  </span>
                  <span className="text-[9px]" style={{ color: 'var(--ink-light)' }}>
                    {format(sale.createdAt, 'dd/MM/yyyy HH:mm')}
                  </span>
                </div>
                <div className="text-xs truncate" style={{ color: 'var(--ink2)' }}>
                  {sale.items.map(i => `${i.name}×${i.quantity}`).join(', ')}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono font-black text-sm mb-1.5" style={{ color: 'var(--ink)' }}>
                  {sale.total.toLocaleString()} MMK
                </div>
                <div className="flex gap-1.5 justify-end">
                  <button onClick={() => openReturn(sale)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest"
                    style={{ background: 'var(--ink)', color: 'var(--gold-pale)' }}>
                    <RotateCcw size={10} /> Return
                  </button>
                  {canDeleteSales && (
                  <button onClick={() => handleDeleteSale(sale)}
                    className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
                    title="မှားရောင်းမိ — လုံးဝဖျက်မည်။ Stock နှင့် ပါဝင်ပစ္စည်း ပြန်တိုးပေးမည်">
                    <Trash2 size={14} />
                  </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {selectedSale && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={closeModal} />
          <div className="relative w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto border"
            style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            {!done ? (
              <>
                <div className="flex justify-between items-center mb-5">
                  <h2 className="font-display italic text-xl" style={{ color: 'var(--ink)' }}>Return မှတ်မည်</h2>
                  <button onClick={closeModal} className="p-1.5 rounded-full hover:opacity-70" style={{ color: 'var(--ink)' }}>
                    <X size={20} />
                  </button>
                </div>

                <div className="rounded-2xl p-4 mb-4 space-y-3" style={{ background: 'var(--card2)' }}>
                  <div className="text-[9px] font-black uppercase tracking-widest mb-1" style={{ color: 'var(--ink-light)' }}>ပြန်ပေးမည့် ပစ္စည်းများ</div>
                  {selectedSale.items.map(item => {
                    const key = lineKeyOf(item);
                    const already = (selectedSale.returnedItems ?? {})[key] || 0;
                    const remaining = Math.max(0, item.quantity - already);
                    const product = allProducts?.find(p => p.id === (item.isBatch ? item.productId.replace('_batch', '') : item.productId));
                    const isDecimalLine = modules.units && !item.isBatch && !item.area && !!product?.allowDecimal;
                    const step = isDecimalLine ? 0.5 : 1;
                    return (
                    <div key={key} className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold truncate" style={{ color: 'var(--ink)' }}>{item.name}</div>
                        {(item.modifiers ?? []).length > 0 && (
                          <div className="text-[9px] truncate" style={{ color: 'var(--ink-light)' }}>{item.modifiers!.map(m => m.optionName).join(', ')}</div>
                        )}
                        {item.area && (
                          <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{item.area.widthFt} ft × {item.area.lengthFt} ft = {item.area.sqFt} sq ft @ {item.area.ratePerSqFt}/sq ft</div>
                        )}
                        <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{item.price.toLocaleString()} × {formatQty(item.quantity)}{already > 0 ? ' · ပြန်ပြီး ' + formatQty(already) : ''}</div>
                      </div>
                      <div className="flex items-center gap-1 rounded-xl px-2 py-1 border" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
                        <button onClick={() => updateReturnQty(key, Math.max(0, roundQty((returnItems[key] || 0) - step)))}
                          className="w-6 h-6 flex items-center justify-center font-black text-lg hover:opacity-70" style={{ color: 'var(--ink)' }}>−</button>
                        {isDecimalLine ? (
                          <input type="number" step="0.001" inputMode="decimal" value={returnItems[key] || 0}
                            onChange={e => updateReturnQty(key, parseFloat(e.target.value) || 0)}
                            className="w-14 text-center font-mono font-black text-sm focus:outline-none bg-transparent"
                            style={{ color: 'var(--ink)' }} />
                        ) : (
                          <span className="w-5 text-center font-mono font-black text-sm" style={{ color: 'var(--ink)' }}>{returnItems[key] || 0}</span>
                        )}
                        <button onClick={() => updateReturnQty(key, Math.min(remaining, roundQty((returnItems[key] || 0) + step)))}
                          className="w-6 h-6 flex items-center justify-center font-black text-lg hover:opacity-70" style={{ color: 'var(--ink)' }}>+</button>
                      </div>
                    </div>
                    );
                  })}
                </div>

                <div className="rounded-2xl p-4 mb-4 flex justify-between items-center bg-red-50">
                  <span className="font-display italic text-lg text-red-700">ပြန်အမ်းငွေ</span>
                  <span className="font-mono text-2xl font-black text-red-700">{refundAmount.toLocaleString()} MMK</span>
                </div>

                <div className="space-y-3 mb-4">
                  <div>
                    <label className="text-[9px] font-black uppercase tracking-widest mb-2 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>အကြောင်းရင်း</label>
                    <input type="text" value={returnReason} onChange={e => setReturnReason(e.target.value)}
                      placeholder="ပစ္စည်းချို့ယွင်း / ဆိုဒ်မကိုက် / အခြား..."
                      className="w-full rounded-xl py-3 px-4 text-sm focus:outline-none"
                      style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl" style={{ background: 'var(--card2)' }}>
                    <div>
                      <div className="text-sm font-black" style={{ color: 'var(--ink)' }}>Stock ပြန်ထည့်မည်</div>
                      <div className="text-[9px] font-bold" style={{ color: 'var(--ink-light)' }}>ပြန်ပေးသည့် ပစ္စည်းကို လက်ကျန်ထဲ ပြန်ထည့်မည်</div>
                      {selectedSale.items.some(i => (i.recipeSnapshot ?? []).length > 0) && (
                        <div className="text-[9px] font-bold text-amber-700">ချက်ပြီးသား ဟင်းပွဲအတွက် ပါဝင်ပစ္စည်း ပြန်မတိုးပါ</div>
                      )}
                    </div>
                    <button onClick={() => setRestockItems(v => !v)}
                      className="w-11 h-6 rounded-full transition-colors relative shrink-0"
                      style={{ background: restockItems ? 'var(--ink)' : 'var(--line-strong)' }}>
                      <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${restockItems ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                </div>

                <div className="flex gap-2 items-start p-3 rounded-xl bg-amber-50 border border-amber-100 mb-4 text-xs text-amber-700 font-bold">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  Return မှတ်တမ်းသည် ရောင်းအားစာရင်းတွင် နုတ်ပြီး ပြသပါမည်
                </div>

                <button onClick={() => { if (selectedSale) void printSaleReprint(selectedSale); }}
                  className="w-full py-3 rounded-xl font-black uppercase tracking-widest text-xs border flex items-center justify-center gap-2 mb-3"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
                  <Printer size={14} /> ပြေစာ ပြန်ထုတ်မည် (REPRINT)
                </button>
                <div className="flex gap-3">
                  <button onClick={closeModal} className="flex-1 py-3.5 rounded-xl font-black uppercase tracking-widest text-xs border"
                    style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>မလုပ်ပါ</button>
                  <button onClick={handleReturn} disabled={!canDeleteSales}
                    className="flex-1 py-3.5 bg-red-600 text-white rounded-xl font-black uppercase tracking-widest text-xs hover:bg-red-700 disabled:opacity-40">
                    Return မှတ်မည်
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center py-8 space-y-4">
                <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle size={32} className="text-emerald-600" />
                </div>
                <h2 className="font-display italic text-2xl" style={{ color: 'var(--ink)' }}>Return မှတ်ပြီးပါပြီ</h2>
                <p className="text-sm" style={{ color: 'var(--ink2)' }}>{refundAmount.toLocaleString()} MMK ပြန်အမ်းမည်</p>
                <p className="text-[9px] font-bold animate-pulse" style={{ color: 'var(--ink-light)' }}>ခဏနေ အလိုအလျောက် ပိတ်မည်...</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}