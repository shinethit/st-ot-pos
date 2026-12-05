'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { db, type Product, type SaleItem, type Customer, type Credit, type ShopModules, getSettings } from '@/lib/db';
import { roundQty, formatQty, formatLevels, hasRecipe, expandDeductions } from '@/lib/stock';
import { DEFAULT_MODULES } from '@/lib/modules';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Search, Plus, Minus, Trash2, CreditCard, Banknote, ScanLine,
  X, User, Percent, Tag, ChevronDown, Printer, Gift, FileText, ShoppingCart,
  Smartphone, BookOpen, LogOut, Camera,
} from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/hooks/use-auth';
// KPay QR and logos render as plain <img> (section 6.4): the QR and
// logo may be Cloudinary URLs, and next/image has no remotePatterns.
import { BarcodeScanner } from '@/components/BarcodeScanner';

// ── Receipt print (settings-aware, HTML-based) ────────────────
async function printKitchenTicket(sale: {
  items: SaleItem[]; tableName?: string; orderType?: 'dine-in' | 'takeaway' | 'delivery'; createdBy: string;
}) {
  const settings = await getSettings();
  const paperWidths: Record<string, string> = { '80mm': '80mm', '58mm': '58mm', 'a5': '148mm' };
  const w = paperWidths[settings.paperSize] ?? '80mm';
  const fontSize = settings.paperSize === '58mm' ? '11px' : '13px';
  const orderTypeLabel = sale.orderType === 'dine-in' ? 'ဆိုင်မှာစား' : sale.orderType === 'takeaway' ? 'ယူသွားမည်' : sale.orderType === 'delivery' ? 'ပို့ဆောင်မည်' : '';
  const linesHtml = sale.items.filter(i => (i.recipeSnapshot ?? []).length > 0 && !i.area).map(i => {
    const mods = (i.modifiers ?? []).map(m => `<div class="row sub"><span>  + ${escapeHtml(m.optionName)}</span><span></span></div>`).join('');
    return `<div class="row"><span>${escapeHtml(i.name)} ×${formatQty(i.quantity)}</span><span></span></div>` + mods;
  }).join('');
  const html = `<!DOCTYPE html><html><head><title>မီးဖိုချောင်</title>
<style>
@page { size: ${w} auto; margin: 4mm; }
* { box-sizing: border-box; }
body { font-family: 'Courier New', monospace; font-size: ${fontSize}; width: ${w}; margin: 0 auto; padding: 6px; background: #fff; }
.c { text-align: center; }
.b { font-weight: bold; }
.line { border-top: 1px dashed #000; margin: 5px 0; }
.row { display: flex; justify-content: space-between; gap: 8px; }
.row.sub span:first-child { padding-left: 10px; }
img.logo { max-width: 65%; max-height: 55px; object-fit: contain; display: block; margin: 0 auto 4px; }
</style></head><body>
${(settings.shopLogoUrl || settings.shopLogo) ? `<img class="logo" src="${settings.shopLogoUrl || settings.shopLogo}" />` : ''}
<div class="c b">${escapeHtml(settings.shopName)}</div>
<div class="c b">မီးဖိုချောင်</div>
<div class="line"></div>
<div class="row"><span>ရက်စွဲ:</span><span>${new Date().toLocaleString('my-MM')}</span></div>
${sale.tableName || sale.orderType ? `<div class="row"><span>စားပွဲ:</span><span>${escapeHtml(sale.tableName ?? '')}${sale.tableName && sale.orderType ? ' · ' : ''}${orderTypeLabel}</span></div>` : ''}
<div class="line"></div>
${linesHtml}
<div class="line"></div>
</body></html>`;
  const win = window.open('', '_blank', 'width=440,height=680');
  if (!win) return;
  win.document.write(html);
  win.document.close();
  if (settings.showPrintPreview) {
    setTimeout(() => win.print(), 400);
  }
}

// Escape user-entered text interpolated into printed HTML (v2.1 §I-5).
// Module scope so printReceipt and printKitchenTicket share it.
function escapeHtml(s: string): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function printReceipt(sale: {
  items: SaleItem[]; total: number; subtotal: number; discountAmount: number;
  taxAmount?: number;
  tableName?: string; orderType?: 'dine-in' | 'takeaway' | 'delivery';
  pointsEarned: number; pointsRedeemed: number; paymentMethod: string;
  kpayPhone?: string; customerName?: string; createdBy: string;
}) {
  const settings = await getSettings();
  const pm = sale.paymentMethod === 'cash' ? 'ငွေသား'
    : sale.paymentMethod === 'kpay' ? `KPay (${settings.kpayPhone || sale.kpayPhone || ''})`
    : 'Card';

  const paperWidths: Record<string, string> = { '80mm': '80mm', '58mm': '58mm', 'a5': '148mm' };
  const w = paperWidths[settings.paperSize] ?? '80mm';
  const fontSize = settings.paperSize === '58mm' ? '11px' : '13px';

  const itemsHtml = sale.items.map(i => {
    const main = `<div class="row"><span>${escapeHtml(i.name)} ×${formatQty(i.quantity)}</span><span>${i.isGift ? 'FOC' : ((i.price - i.discountAmount) * i.quantity).toLocaleString() + ' MMK'}</span></div>`;
    const mods = (i.modifiers ?? []).map(m => `<div class="row sub"><span>  + ${escapeHtml(m.optionName)}</span><span>${m.priceDelta > 0 ? m.priceDelta.toLocaleString() + ' MMK' : 'ပါဝင်'}</span></div>`).join('');
    const area = i.area ? `<div class="row sub"><span>${i.area.widthFt} ft × ${i.area.lengthFt} ft = ${i.area.sqFt} sq ft @ ${i.area.ratePerSqFt}/sq ft</span><span></span></div>` : '';
    return main + mods + area;
  }).join('');

  const html = `<!DOCTYPE html><html><head><title>ပြေစာ</title>
<style>
@page { size: ${w} auto; margin: 4mm; }
* { box-sizing: border-box; }
body { font-family: 'Courier New', monospace; font-size: ${fontSize}; width: ${w}; margin: 0 auto; padding: 6px; background: #fff; }
.c { text-align: center; }
.b { font-weight: bold; }
.line { border-top: 1px dashed #000; margin: 5px 0; }
.row { display: flex; justify-content: space-between; gap: 8px; }
.row span:last-child { text-align: right; white-space: nowrap; }
.row.sub span:first-child { padding-left: 10px; }
img.logo { max-width: 65%; max-height: 55px; object-fit: contain; display: block; margin: 0 auto 4px; }
</style></head><body>
${(settings.shopLogoUrl || settings.shopLogo) ? `<img class="logo" src="${settings.shopLogoUrl || settings.shopLogo}" />` : ''}
<div class="c b">${escapeHtml(settings.shopName)}</div>
${settings.shopAddress ? `<div class="c" style="font-size:0.9em">${escapeHtml(settings.shopAddress)}</div>` : ''}
${settings.shopPhone ? `<div class="c" style="font-size:0.9em">Ph: ${escapeHtml(settings.shopPhone)}</div>` : ''}
<div class="line"></div>
<div class="row"><span>ရက်စွဲ:</span><span>${new Date().toLocaleString('my-MM')}</span></div>
<div class="row"><span>ရောင်းသူ:</span><span>${escapeHtml(sale.createdBy)}</span></div>
${sale.customerName ? `<div class="row"><span>ဝယ်သူ:</span><span>${escapeHtml(sale.customerName)}</span></div>` : ''}
${sale.tableName || sale.orderType ? `<div class="row"><span>စားပွဲ:</span><span>${escapeHtml(sale.tableName ?? '')}${sale.tableName && sale.orderType ? ' · ' : ''}${sale.orderType === 'dine-in' ? 'ဆိုင်မှာစား' : sale.orderType === 'takeaway' ? 'ယူသွားမည်' : sale.orderType === 'delivery' ? 'ပို့ဆောင်မည်' : ''}</span></div>` : ''}
<div class="line"></div>
${itemsHtml}
<div class="line"></div>
<div class="row"><span>အသားတင်:</span><span>${sale.subtotal.toLocaleString()} MMK</span></div>
${sale.discountAmount > 0 ? `<div class="row"><span>လျှော့စျေး:</span><span>-${sale.discountAmount.toLocaleString()} MMK</span></div>` : ''}
${sale.taxAmount && sale.taxAmount > 0 ? `<div class="row"><span>အခွန်:</span><span>${sale.taxAmount.toLocaleString()} MMK</span></div>` : ''}
${sale.pointsRedeemed > 0 ? `<div class="row"><span>မှတ်ကြေး:</span><span>-${(sale.pointsRedeemed * 10).toLocaleString()} MMK</span></div>` : ''}
<div class="line"></div>
<div class="row b"><span>ကျသင့်ငွေ</span><span>${sale.total.toLocaleString()} MMK</span></div>
<div class="row"><span>ငွေပေး:</span><span>${pm}</span></div>
<div class="line"></div>
${sale.pointsEarned > 0 ? `<div class="c">ရရှိသောအမှတ်: +${sale.pointsEarned}</div>` : ''}
<div class="c">${settings.receiptFooter || 'ကျေးဇူးတင်ပါသည်'}</div>
</body></html>`;

  const win = window.open('', '_blank', 'width=440,height=680');
  if (!win) return;
  win.document.write(html);
  win.document.close();
  if (settings.showPrintPreview) {
    setTimeout(() => win.print(), 400);
  }
}

// ── Memoised product card ─────────────────────────────────────
function lineKeyOf(item: SaleItem): string { return item.lineKey ?? item.productId; }

function sellFactor(p: Product): number {
  return p.sellUnit && p.sellUnit !== p.unit && (p.basePerSellUnit ?? 0) > 0 ? p.basePerSellUnit! : 1;
}

function maxServingsFor(p: Product, all: Product[] | undefined): number | undefined {
  if (!hasRecipe(p)) return undefined;
  let min: number | undefined;
  for (const line of p.recipe ?? []) {
    const ing = (all ?? []).find(x => x.id === line.ingredientId);
    const servings = ing && line.qtyPerServing > 0 ? Math.floor(ing.stock / line.qtyPerServing) : 0;
    min = min === undefined ? servings : Math.min(min, servings);
  }
  return min ?? 0;
}

function scarcestIngredient(p: Product, all: Product[] | undefined): { ingredientId: string; name: string } | undefined {
  if (!hasRecipe(p)) return undefined;
  let worst: { ingredientId: string; name: string; servings: number } | undefined;
  for (const line of p.recipe ?? []) {
    const ing = (all ?? []).find(x => x.id === line.ingredientId);
    const servings = ing && line.qtyPerServing > 0 ? Math.floor(ing.stock / line.qtyPerServing) : 0;
    if (!worst || servings < worst.servings) worst = { ingredientId: line.ingredientId, name: ing?.name ?? line.ingredientId, servings };
  }
  return worst ? { ingredientId: worst.ingredientId, name: worst.name } : undefined;
}

const ProductCard = React.memo(function ProductCard({ product, onAdd, onAddBatch, maxServings, unitsOn }: { product: Product; onAdd: (p: Product) => void; onAddBatch?: (p: Product) => void; maxServings?: number; unitsOn?: boolean }) {
  const isRecipeDish = hasRecipe(product);
  const outOfStock = product.isService ? false : isRecipeDish ? (maxServings ?? 1) === 0 : product.stock === 0;
  const hasBatch = product.batchEnabled && product.batchSize && product.batchUnit;
  return (
    <div className={`bg-white rounded-2xl border text-left shadow-sm ${
        outOfStock ? 'border-[#2C2420]/5 opacity-50' : 'border-[#2C2420]/5'
      }`}>
      <button
        onClick={() => !outOfStock && onAdd(product)}
        disabled={outOfStock}
        className="w-full p-3 text-left transition-colors active:scale-95"
      >
      {(product.imageUrl || product.imageBase64) && (
        <div className="w-full h-16 rounded-lg overflow-hidden mb-2 -mx-0">
          <img src={product.imageUrl || product.imageBase64} data-fallback={product.imageBase64 || ''} onError={e => { const t = e.currentTarget; const fb = t.getAttribute('data-fallback'); if (fb && t.src !== fb) t.src = fb; }} className="w-full h-full object-cover" />
        </div>
      )}
      <div className="flex items-center gap-1 mb-1">
        <div className="text-[8px] uppercase font-black opacity-30 tracking-widest text-[#8B6B4F] truncate flex-1">{product.category}</div>
        {product.isService && <span className="text-[7px] font-black px-1 py-0.5 rounded shrink-0" style={{ background: 'var(--gold-dim)', color: 'var(--gold)' }}>SVC</span>}
      </div>
      <div className="font-bold text-xs mb-2 line-clamp-2 h-8 text-[#2C2420]">{product.name}</div>
      <div className="flex items-end justify-between gap-1">
        <div className="font-mono font-black text-sm text-[#2C2420]">{product.price === 0 ? <span className="text-amber-500 text-[9px]">ဈေးမသတ်မှတ်ရသေး</span> : product.price.toLocaleString()}</div>
        <div className={`text-[8px] font-black px-1.5 py-0.5 rounded shrink-0 ${
          outOfStock ? 'bg-gray-100 text-gray-400' : !isRecipeDish && product.stock < 10 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'
        }`}>{outOfStock ? 'ပြတ်' : product.isService ? '∞' : isRecipeDish ? '—' : (unitsOn ? formatLevels(product.stock, product.unitLevels, product.unit, false) : formatQty(product.stock)) + (unitsOn && product.sellUnit && product.sellUnit !== product.unit ? ' (' + formatQty(product.stock / sellFactor(product)) + ' ' + product.sellUnit + ')' : '')}</div>
      </div>
      </button>
      {unitsOn && hasBatch && !outOfStock && (
        <button
          onClick={() => onAddBatch?.(product)}
          className="w-full px-3 pb-2.5 text-[9px] font-black uppercase tracking-widest rounded-b-2xl transition-colors active:scale-95"
          style={{ color: 'var(--gold)', background: 'var(--gold-dim)' }}
        >
          + {product.batchUnit} ({product.batchSize} pcs · {(product.batchPrice ?? (product.price * (product.batchSize ?? 1))).toLocaleString()} Ks)
        </button>
      )}
    </div>
  );
});

// ── Modal wrapper ─────────────────────────────────────────────
function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full sm:max-w-md bg-[#FDFCF8] rounded-t-3xl sm:rounded-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
        {title ? (<div className="px-5 pt-5"><h2 className="font-display italic text-xl text-[#2C2420]">{title}</h2></div>) : null}
        {children}
      </div>
    </div>
  );
}

// ── KPay Info Modal ───────────────────────────────────────────
function KPayModal({ open, onClose, total, kpayPhone, kpayName, kpayQr, kpayQrFallback }: {
  open: boolean; onClose: () => void; total: number;
  kpayPhone: string; kpayName: string; kpayQr: string; kpayQrFallback?: string;
}) {
  return (
    <Modal open={open} onClose={onClose}>
      <div className="p-6 text-center space-y-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-display italic text-xl text-[#2C2420]">KPay လွှဲရန်</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-[#2C2420]/5 rounded-full"><X size={20} /></button>
        </div>
        <div className="bg-[#E8F5E9] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-center gap-2 text-green-700">
            <Smartphone size={20} />
            <span className="font-black text-lg">{kpayPhone || '09xxxxxxxxx'}</span>
          </div>
          {kpayName && <p className="text-sm font-bold text-green-700">{kpayName}</p>}
          {kpayQr ? (
            <div className="relative w-48 h-48 mx-auto rounded-xl overflow-hidden border-4 border-white shadow">
              <img src={kpayQr} alt="KPay QR" data-fallback={kpayQrFallback || ''} onError={e => { const t = e.currentTarget; const fb = t.getAttribute('data-fallback'); if (fb && t.src !== fb) t.src = fb; }} className="absolute inset-0 h-full w-full object-contain" />
            </div>
          ) : (
            <div className="w-48 h-48 mx-auto bg-white rounded-xl flex items-center justify-center border-2 border-dashed border-green-300">
              <p className="text-xs text-green-400 font-bold text-center px-4">QR Code<br/>(Settings တွင် Upload လုပ်ပါ)</p>
            </div>
          )}
        </div>
        <div className="bg-[#2C2420] rounded-2xl p-4">
          <p className="text-[10px] text-[#FDFCF8]/50 uppercase tracking-widest font-black mb-1">လွှဲရမည့်ပမာဏ</p>
          <p className="font-mono text-3xl font-black text-[#C5A880]">{total.toLocaleString()} MMK</p>
        </div>
        <button onClick={onClose} className="w-full py-3.5 bg-green-600 text-white rounded-xl font-black uppercase tracking-widest text-sm hover:bg-green-700 transition-colors">
          လွှဲပြီး ငွေချေမည်
        </button>
      </div>
    </Modal>
  );
}

// ── Main POS Page ─────────────────────────────────────────────
export default function PosPage() {
  const { session, logout } = useAuth();
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [serviceModal, setServiceModal] = useState(false);
  const [svcName, setSvcName] = useState('');
  const [svcPrice, setSvcPrice] = useState('');
  const [editingPrice, setEditingPrice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isKPayModalOpen, setIsKPayModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'kpay' | 'card'>('cash');
  const [checkoutDone, setCheckoutDone] = useState(false);
  const [isCreditMode, setIsCreditMode] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // KPay settings
  const [kpayPhone, setKpayPhone] = useState('');
  const [kpayName, setKpayName] = useState('');
  const [kpayQr, setKpayQr] = useState('');
  const [kpayQrFallback, setKpayQrFallback] = useState('');

  // Tax + points settings (from Settings)
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxPct, setTaxPct] = useState(0);
  const [pointsPerAmount, setPointsPerAmount] = useState(1000);
  const [isProcessing, setIsProcessing] = useState(false);

  // Customer
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [isNewCustomerModalOpen, setIsNewCustomerModalOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');

  // Discount & points
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [discountValue, setDiscountValue] = useState(0);
  const [redeemPoints, setRedeemPoints] = useState(0);

  // Table + order type (v2.1)
  const [selectedTable, setSelectedTable] = useState<{ id: number; name: string } | null>(null);
  const [orderType, setOrderType] = useState<'dine-in' | 'takeaway' | 'delivery'>('takeaway');
  const [showTableModal, setShowTableModal] = useState(false);
  // Modifier picker (v2.1): pickerEditKey is the lineKey being edited, null for a new add
  const [pickerProduct, setPickerProduct] = useState<Product | null>(null);
  const [pickerSelections, setPickerSelections] = useState<Record<string, string[]>>({});
  const [pickerEditKey, setPickerEditKey] = useState<string | null>(null);
  // Area editor (v2.1): svc* fields double as the product area editor; svcProduct set = new
  // product area line, svcEditKey set = editing an existing area line, both null = ad-hoc +Svc line
  const [svcProduct, setSvcProduct] = useState<Product | null>(null);
  const [svcEditKey, setSvcEditKey] = useState<string | null>(null);
  const [svcAreaWidth, setSvcAreaWidth] = useState('');
  const [svcAreaLength, setSvcAreaLength] = useState('');
  const [svcAreaRate, setSvcAreaRate] = useState('');
  // Quotation (v2.1)
  const [showQuoteModal, setShowQuoteModal] = useState(false);
  const [quoteCustomerName, setQuoteCustomerName] = useState('');
  const [quotePhone, setQuotePhone] = useState('');
  const [quoteValidUntil, setQuoteValidUntil] = useState('');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [pendingConversion, setPendingConversion] = useState<{ quotationId: number } | null>(null);
  const [editQuotation, setEditQuotation] = useState<{ quotationId: number } | null>(null);

  // Module toggles (v2.3): read from the settings row. POS loads
  // settings on mount and remounts on navigation, so a toggle flipped
  // in Settings is visible the next time POS opens.
  const [modules, setModules] = useState<ShopModules>(DEFAULT_MODULES);

  // Load KPay settings
  useEffect(() => {
    getSettings().then(s => {
      setModules(s.modules ?? DEFAULT_MODULES);
      setKpayPhone(s.kpayPhone);
      setKpayName(s.kpayName);
      setKpayQr(s.kpayQrImageUrl || s.kpayQrImage);
      setKpayQrFallback(s.kpayQrImage);
      setTaxEnabled(s.taxEnabled ?? false);
      setTaxPct(s.taxPct ?? 0);
      setPointsPerAmount(s.pointsPerAmount > 0 ? s.pointsPerAmount : 1000);
    });
  }, []);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 200);
    return () => clearTimeout(t);
  }, [search]);

  // Intake a quotation conversion request (v2.1)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('st-pos:pending-quotation');
      if (raw) {
        sessionStorage.removeItem('st-pos:pending-quotation');
        const data = JSON.parse(raw);
        if (Array.isArray(data.items)) {
          setCart(data.items);
          // Tables OFF (§3.3): drop the quotation's stored table
          // context for THIS sale only; the quotation row is untouched.
          // The intake effect runs on mount, before the modules state
          // loads, so read the stored settings row directly (the
          // AppLayout gate already ran detection before POS mounted).
          void getSettings().then(s => {
            if ((s.modules ?? DEFAULT_MODULES).tables) {
              setSelectedTable(typeof data.tableId === 'number' && data.tableName ? { id: data.tableId, name: data.tableName } : null);
              if (data.orderType) setOrderType(data.orderType);
            }
          });
          setPendingConversion({ quotationId: data.quotationId });
        }
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Intake a quotation edit request (v2.1)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('st-pos:edit-quotation');
      if (raw) {
        sessionStorage.removeItem('st-pos:edit-quotation');
        const data = JSON.parse(raw);
        if (Array.isArray(data.items)) {
          setCart(data.items);
          // Tables OFF (§3.3): drop the quotation's stored table
          // context for THIS edit only; the quotation row is untouched
          // (saveQuotationChanges keeps its stored fields while OFF).
          // Read the stored settings row directly: see pos-30.
          void getSettings().then(s => {
            if ((s.modules ?? DEFAULT_MODULES).tables) {
              setSelectedTable(typeof data.tableId === 'number' && data.tableName ? { id: data.tableId, name: data.tableName } : null);
              if (data.orderType) setOrderType(data.orderType);
            }
          });
          setEditQuotation({ quotationId: data.quotationId });
          setPendingConversion(null);
          setQuoteCustomerName(data.customerName ?? '');
          setQuotePhone(data.customerPhone ?? '');
          if (data.validUntil) {
            const d = new Date(data.validUntil);
            const pad = (n: number) => String(n).padStart(2, '0');
            setQuoteValidUntil(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()));
          }
          setQuoteNotes(data.notes ?? '');
        }
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allProducts = useLiveQuery(() => db.products.toArray());
  const allCustomers = useLiveQuery(() => db.customers.toArray());

  // Permissions (same pattern as AppLayout): admin or 'apply_discount'
  const userRecord = useLiveQuery(
    () => session?.userId ? db.users.get(session.userId) : Promise.resolve(undefined),
    [session?.userId]
  );
  const canDiscount = session?.role === 'admin' || (userRecord?.permissions ?? []).includes('apply_discount');

  const diningTables = useLiveQuery(() => db.diningTables.filter(t => t.active).toArray());

  const lineProduct = (item: SaleItem) => (allProducts || []).find(p => p.id === (item.isBatch ? item.productId.replace('_batch', '') : item.productId));

  const filteredProducts = useMemo(() => {
    const products = allProducts || [];
    // Module gates (v2.3): service products and recipe dishes are
    // hidden from the grid/search while their module is OFF.
    // Products WITH modifierGroups but WITHOUT a recipe still sell
    // at base price (the picker is gated separately in addToCart).
    const visible = products.filter(p => (modules.service || !p.isService) && (modules.recipe || !hasRecipe(p)));
    if (!debouncedSearch) return visible;
    const s = debouncedSearch.toLowerCase();
    return visible.filter(p => p.name.toLowerCase().includes(s) || p.barcode.includes(s) || (p.sku ?? '').toLowerCase().includes(s));
  }, [allProducts, debouncedSearch, modules]);

  const filteredCustomers = useMemo(() => {
    const customers = allCustomers || [];
    if (!customerSearch) return customers;
    const s = customerSearch.toLowerCase();
    return customers.filter(c => c.name.toLowerCase().includes(s) || c.phone.includes(s) || c.customerId.includes(s));
  }, [allCustomers, customerSearch]);

  const currentCustomer = useMemo(() => {
    if (!selectedCustomer?.id || !allCustomers) return selectedCustomer;
    return allCustomers.find(c => c.id === selectedCustomer.id) || selectedCustomer;
  }, [allCustomers, selectedCustomer]);

  // Cart
  const updateCartPrice = (lineKey: string, newPrice: number) => {
    setCart(prev => {
      const item = prev.find(i => lineKeyOf(i) === lineKey);
      if (item && item.price !== newPrice && newPrice > 0) {
        // Log price change
        db.priceLogs.add({
          productId: item.productId,
          productName: item.name,
          oldPrice: item.price,
          newPrice: Math.max(0, newPrice),
          changedBy: session?.username ?? 'unknown',
          createdAt: Date.now(),
        }).catch(() => {});
      }
      return prev.map(i => lineKeyOf(i) === lineKey ? { ...i, price: Math.max(0, newPrice), ...(i.isGift ? { discountAmount: Math.max(0, newPrice), discountValue: Math.max(0, newPrice), discountType: 'fixed' as const } : {}) } : i);
    });
  };

  const clearSvcForm = () => {
    setSvcName(''); setSvcPrice(''); setSvcProduct(null); setSvcEditKey(null);
    setSvcAreaWidth(''); setSvcAreaLength(''); setSvcAreaRate('');
  };

  const addServiceItem = () => {
    const name = svcName.trim();
    if (!name) return;
    const w = parseFloat(svcAreaWidth) || 0;
    const l = parseFloat(svcAreaLength) || 0;
    const r = parseFloat(svcAreaRate) || 0;
    const hasAreaInput = svcAreaWidth.trim() !== '' || svcAreaLength.trim() !== '' || svcAreaRate.trim() !== '';
    if (hasAreaInput && !(w > 0 && l > 0 && r > 0)) { alert('အကျယ်၊ အလျား နှင့် နှုန်း သုံးခုလုံး ဖြည့်ပါ'); return; }
    if ((svcEditKey || svcProduct) && !hasAreaInput) { alert('အကျယ်၊ အလျား နှင့် နှုန်း သုံးခုလုံး ဖြည့်ပါ'); return; }
    if (hasAreaInput) {
      const sqFt = Math.round(w * l * 100) / 100;
      const amount = Math.round(sqFt * r);
      const area = { widthFt: w, lengthFt: l, ratePerSqFt: r, sqFt };
      if (svcEditKey) {
        setCart(prev => prev.map(i => lineKeyOf(i) === svcEditKey ? { ...i, name, price: amount, area, quantity: 1, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0 } : i));
      } else if (svcProduct) {
        const lineKey = 'area_' + Date.now();
        setCart(prev => [...prev, { productId: svcProduct.id!, lineKey, name, price: amount, basePrice: svcProduct.price, area, quantity: 1, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0, isGift: false }]);
      } else {
        const id = 'svc_' + Date.now();
        setCart(prev => [...prev, { productId: id, lineKey: id, name, price: amount, area, quantity: 1, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0, isGift: false }]);
      }
      clearSvcForm(); setServiceModal(false);
      return;
    }
    const price = parseFloat(svcPrice) || 0;
    const id = 'svc_' + Date.now();
    setCart(prev => [...prev, { productId: id, lineKey: id, name, price, quantity: 1, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0, isGift: false }]);
    clearSvcForm(); setServiceModal(false);
  };

  const openAreaEditorForProduct = (product: Product) => {
    setSvcProduct(product);
    setSvcEditKey(null);
    setSvcName(product.name);
    setSvcPrice('');
    setSvcAreaWidth('');
    setSvcAreaLength('');
    setSvcAreaRate(product.labourRatePerSqFt ? String(product.labourRatePerSqFt) : '');
    setServiceModal(true);
  };

  const openAreaEdit = (lineKey: string) => {
    const item = cart.find(i => lineKeyOf(i) === lineKey);
    if (!item || !item.area) return;
    setSvcProduct(null);
    setSvcEditKey(lineKey);
    setSvcName(item.name);
    setSvcPrice('');
    setSvcAreaWidth(String(item.area.widthFt));
    setSvcAreaLength(String(item.area.lengthFt));
    setSvcAreaRate(String(item.area.ratePerSqFt));
    setServiceModal(true);
  };

  const addToCart = useCallback((product: Product, asBatch = false) => {
    // Module gates (v2.3): a product whose module is OFF cannot be
    // added. This also covers the barcode scanner, which calls
    // addToCart directly and bypasses the grid filter.
    if (!modules.service && product.isService) return;
    if (!modules.recipe && hasRecipe(product)) return;
    if (!modules.units && asBatch) return;
    if (modules.recipe && !asBatch && (product.modifierGroups ?? []).length > 0) {
      setPickerProduct(product);
      setPickerSelections({});
      setPickerEditKey(null);
      return;
    }
    if (modules.service && !asBatch && product.isService && product.labourRatePerSqFt) {
      openAreaEditorForProduct(product);
      return;
    }
    if (!product.isService && !hasRecipe(product) && product.stock === 0) return;
    if (hasRecipe(product) && !asBatch) {
      const servings = maxServingsFor(product, allProducts);
      if (servings === 0) {
        const worst = scarcestIngredient(product, allProducts);
        alert(`"${product.name} — ${worst?.name ?? 'ပါဝင်ပစ္စည်း'}" လက်ကျန် မလုံလောက်ပါ။`);
        return;
      }
    }
    const batchSize = product.batchSize ?? 1;
    const usePrice = asBatch
      ? (product.batchPrice ?? product.price * batchSize)
      : product.price;
    const batchKey = asBatch ? `${product.id!}_batch` : product.id!;
    const factor = modules.units ? sellFactor(product) : 1;
    setCart(prev => {
      const ex = prev.find(i => lineKeyOf(i) === batchKey);
      if (ex) {
        const nextQty = ex.quantity + 1;
        if (hasRecipe(product) && !asBatch) {
          const servings = maxServingsFor(product, allProducts);
          if (servings !== undefined && nextQty > servings) return prev;
        }
        const pcsNeeded = asBatch ? nextQty * batchSize : roundQty(nextQty * factor);
        if (!product.isService && !hasRecipe(product) && pcsNeeded > product.stock) return prev;
        return prev.map(i => lineKeyOf(i) === batchKey ? { ...i, quantity: i.quantity + 1 } : i);
      }
      const pcsNeeded = asBatch ? batchSize : roundQty(factor);
      if (!product.isService && !hasRecipe(product) && pcsNeeded > product.stock) return prev;
      if (hasRecipe(product) && !asBatch && (maxServingsFor(product, allProducts) ?? 1) < 1) return prev;
      return [...prev, {
        productId: batchKey,
        lineKey: batchKey,
        basePrice: usePrice,
        recipeSnapshot: product.recipe ? product.recipe.map(l => ({ ...l })) : undefined,
        name: asBatch ? `${product.name} (${product.batchUnit ?? 'Batch'})` : product.name,
        price: usePrice,
        quantity: 1,
        discountAmount: 0, discountType: 'fixed' as const, discountValue: 0,
        isGift: false,
        isBatch: asBatch,
        batchSize: asBatch ? batchSize : undefined,
        batchUnit: asBatch ? (product.batchUnit ?? 'Batch') : undefined,
      }];
    });
  }, [allProducts, modules]);

  const addBatch = useCallback((p: Product) => addToCart(p, true), [addToCart]);

  const togglePickerOption = (groupId: string, optionId: string, multi: boolean) => {
    setPickerSelections(prev => {
      const cur = prev[groupId] ?? [];
      if (multi) return { ...prev, [groupId]: cur.includes(optionId) ? cur.filter(id => id !== optionId) : [...cur, optionId] };
      return { ...prev, [groupId]: [optionId] };
    });
  };

  const openPickerForLine = (lineKey: string) => {
    const item = cart.find(i => lineKeyOf(i) === lineKey);
    if (!item || item.isBatch) return;
    const product = lineProduct(item);
    if (!product) return;
    const prefill: Record<string, string[]> = {};
    for (const m of item.modifiers ?? []) {
      prefill[m.groupId] = [...(prefill[m.groupId] ?? []), m.optionId];
    }
    setPickerProduct(product);
    setPickerSelections(prefill);
    setPickerEditKey(lineKey);
  };

  const confirmPickerAdd = () => {
    if (!pickerProduct) return;
    const groups = pickerProduct.modifierGroups ?? [];
    if (groups.some(g => g.required && (pickerSelections[g.id] ?? []).length === 0)) return;
    const selected: NonNullable<SaleItem['modifiers']> = [];
    let delta = 0;
    for (const g of groups) {
      for (const oid of pickerSelections[g.id] ?? []) {
        const opt = g.options.find(o => o.id === oid);
        if (opt) { selected.push({ groupId: g.id, groupName: g.name, optionId: opt.id, optionName: opt.name, priceDelta: opt.priceDelta }); delta += opt.priceDelta; }
      }
    }
    const sortedIds = selected.map(s => s.optionId).sort();
    const lineKey = sortedIds.length > 0 ? pickerProduct.id! + '__' + sortedIds.join(',') : pickerProduct.id!;
    const price = pickerProduct.price + delta;
    const snapshot = pickerProduct.recipe ? pickerProduct.recipe.map(l => ({ ...l })) : undefined;
    if (pickerEditKey) {
      const editKey = pickerEditKey;
      setCart(prev => {
        const edited = prev.find(i => lineKeyOf(i) === editKey);
        if (!edited) return prev;
        const newLine = { ...edited, lineKey, price, basePrice: pickerProduct.price, modifiers: selected, recipeSnapshot: snapshot, isGift: false, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0 };
        if (lineKey === editKey) return prev.map(i => lineKeyOf(i) === editKey ? newLine : i);
        const collision = prev.find(i => lineKeyOf(i) === lineKey);
        if (collision) return prev.filter(i => lineKeyOf(i) !== editKey).map(i => lineKeyOf(i) === lineKey ? { ...i, quantity: roundQty(i.quantity + edited.quantity) } : i);
        return prev.map(i => lineKeyOf(i) === editKey ? newLine : i);
      });
    } else {
      setCart(prev => {
        const ex = prev.find(i => lineKeyOf(i) === lineKey);
        if (ex) return prev.map(i => lineKeyOf(i) === lineKey ? { ...i, quantity: roundQty(i.quantity + 1) } : i);
        return [...prev, { productId: pickerProduct.id!, lineKey, name: pickerProduct.name, price, basePrice: pickerProduct.price, modifiers: selected, recipeSnapshot: snapshot, quantity: 1, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0, isGift: false }];
      });
    }
    setPickerProduct(null); setPickerSelections({}); setPickerEditKey(null);
  };

  const updateQuantity = useCallback((lineKey: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (lineKeyOf(item) !== lineKey) return item;
      if (item.area) {
        const next = roundQty(item.quantity + delta);
        return next <= 0 ? { ...item, quantity: 0 } : item;
      }
      if (item.productId.startsWith('svc_')) return { ...item, quantity: roundQty(Math.max(0, item.quantity + delta)) };
      const realId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
      const product = allProducts?.find(p => p.id === realId);
      if (product?.isService) return { ...item, quantity: roundQty(Math.max(0, item.quantity + delta)) };
      const stock = product?.stock ?? Infinity;
      let next = roundQty(item.quantity + delta);
      if (next > 0 && next < 0.001) next = 0.001;
      let cap: number;
      if (product && hasRecipe(product)) cap = maxServingsFor(product, allProducts) ?? Infinity;
      else if (item.isBatch) cap = Math.floor(stock / (item.batchSize ?? 1));
      else if (modules.units && product?.allowDecimal) cap = roundQty(stock / sellFactor(product));
      else cap = Math.floor(stock / (product && modules.units ? sellFactor(product) : 1));
      return { ...item, quantity: Math.min(cap, next) };
    }).filter(i => i.quantity > 0));
  }, [allProducts, modules]);

  const updateQuantityTo = useCallback((lineKey: string, value: number) => {
    if (!Number.isFinite(value)) return;
    setCart(prev => prev.map(item => {
      if (lineKeyOf(item) !== lineKey) return item;
      if (item.area) return value <= 0 ? { ...item, quantity: 0 } : item;
      let next = roundQty(value);
      if (next <= 0) return { ...item, quantity: 0 };
      const realId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
      const product = allProducts?.find(p => p.id === realId);
      if (item.productId.startsWith('svc_') || product?.isService) {
        if (product?.allowDecimal && next < 0.001) next = 0.001;
        return { ...item, quantity: next };
      }
      const stock = product?.stock ?? Infinity;
      if (product && !(modules.units && product.allowDecimal)) next = Math.floor(next);
      let cap: number;
      if (product && hasRecipe(product)) cap = maxServingsFor(product, allProducts) ?? Infinity;
      else if (item.isBatch) cap = Math.floor(stock / (item.batchSize ?? 1));
      else if (modules.units && product?.allowDecimal) cap = roundQty(stock / sellFactor(product));
      else cap = Math.floor(stock / (product && modules.units ? sellFactor(product) : 1));
      if (modules.units && product?.allowDecimal && !item.isBatch && next < 0.001) next = 0.001;
      return { ...item, quantity: Math.min(cap, next) };
    }).filter(i => i.quantity > 0));
  }, [allProducts, modules]);

  const updateItemDiscount = useCallback((lineKey: string, type: 'fixed' | 'percent', value: number) => {
    if (!canDiscount) return;
    setCart(prev => prev.map(item => {
      if (lineKeyOf(item) !== lineKey) return item;
      if (item.isGift) return item;
      return { ...item, discountType: type, discountValue: value, discountAmount: type === 'percent' ? (item.price * value) / 100 : value };
    }));
  }, [canDiscount]);

  const toggleItemGift = (lineKey: string) => {
    if (!canDiscount) return;
    setCart(prev => prev.map(item => {
      if (lineKeyOf(item) !== lineKey) return item;
      if (item.isGift) return { ...item, isGift: false, discountType: 'fixed' as const, discountValue: 0, discountAmount: 0 };
      return { ...item, isGift: true, discountType: 'fixed' as const, discountValue: item.price, discountAmount: item.price };
    }));
  };


  // ── Barcode scan handler ────────────────────────────────────── ──────────────────────────────────────
  const handleBarcodeDetected = useCallback((code: string) => {
    setIsScannerOpen(false);
    const products = allProducts || [];
    // Try exact barcode match first
    const exact = products.find(p => p.barcode === code);
    if (exact) {
      addToCart(exact);
      return;
    }
    // Fallback: put barcode into search box so user can confirm
    setSearch(code);
  }, [allProducts, addToCart]);

  // Totals
  const grossTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);
  const rawItemDiscount = cart.reduce((s, i) => s + i.discountAmount * i.quantity, 0);
  const giftDiscount = cart.reduce((s, i) => s + (i.isGift ? i.discountAmount * i.quantity : 0), 0);
  const totalItemDiscount = canDiscount ? rawItemDiscount : giftDiscount;
  const subtotal = grossTotal - totalItemDiscount;
  const rawTxnDiscount = discountType === 'percent' ? (subtotal * discountValue) / 100 : discountValue;
  const txnDiscount = canDiscount ? rawTxnDiscount : 0;
  const maxRedeem = currentCustomer ? Math.min(currentCustomer.points, Math.floor((subtotal - txnDiscount) / 10)) : 0;
  const pointsDiscount = redeemPoints * 10;
  const taxAmount = taxEnabled ? Math.round((subtotal - txnDiscount - pointsDiscount) * taxPct / 100) : 0;
  const total = Math.max(0, subtotal - txnDiscount - pointsDiscount + taxAmount);
  const pointsEarned = pointsPerAmount > 0 ? Math.floor(total / pointsPerAmount) : 0;

  // Quotation totals (v2.1): one shared shape for the quotation
  // modal, saveQuotationChanges and handleQuoteSave, matching the
  // checkout total shown in the cart.
  const getTotals = () => ({ subtotal, subtotalDiscount: txnDiscount, itemDiscount: totalItemDiscount, taxAmount, total });

  // Save edits to an existing quotation (F4: edit path)
  const saveQuotationChanges = async () => {
    if (!editQuotation || cart.length === 0) return;
    const existing = await db.quotations.get(editQuotation.quotationId);
    if (!existing) { alert('ဈေးနှုန်းစာရင်း မတွေ့ပါ'); return; }
    if (existing.status === 'converted') { alert('အသုံးပြုပြီးသော ဈေးနှုန်းစာရင်းကို ပြင်ဆင်၍မရပါ'); return; }
    const calc = getTotals();
    await db.quotations.update(editQuotation.quotationId, {
      items: cart,
      subtotal: calc.subtotal,
      discountAmount: calc.subtotalDiscount + calc.itemDiscount,
      taxAmount: calc.taxAmount,
      total: calc.total,
      customerName: quoteCustomerName.trim() || undefined,
      customerPhone: quotePhone.trim() || undefined,
      tableId: modules.tables ? selectedTable?.id : existing.tableId,
      tableName: modules.tables ? selectedTable?.name : existing.tableName,
      orderType: modules.tables ? orderType : existing.orderType,
      validUntil: quoteValidUntil ? new Date(quoteValidUntil + 'T23:59:59').getTime() : existing.validUntil,
      notes: quoteNotes.trim() || undefined,
      updatedAt: Date.now(),
    });
    setShowQuoteModal(false);
    setEditQuotation(null);
    alert('ဈေးနှုန်းစာရင်း ပြင်ဆင်ပြီး');
  };

  // Create a new quotation from the cart (R3: create path; when
  // editing, delegate to saveQuotationChanges). No customer, stock
  // or product writes; the cart stays intact.
  const handleQuoteSave = async () => {
    if (editQuotation) { await saveQuotationChanges(); return; }
    if (cart.length === 0) return;
    const calc = getTotals();
    const quoteNo = 'QT-' + format(new Date(), 'yyyyMMddHHmmss');
    const now = Date.now();
    await db.quotations.add({
      quoteNo,
      items: JSON.parse(JSON.stringify(cart)),
      subtotal: calc.subtotal,
      discountAmount: calc.subtotalDiscount + calc.itemDiscount,
      discountType,
      discountValue,
      taxAmount: calc.taxAmount,
      total: calc.total,
      customerName: quoteCustomerName.trim(),
      customerPhone: quotePhone.trim() || undefined,
      tableId: modules.tables ? selectedTable?.id : undefined,
      tableName: modules.tables ? selectedTable?.name : undefined,
      orderType: modules.tables ? orderType : undefined,
      validUntil: quoteValidUntil ? new Date(quoteValidUntil + 'T23:59:59').getTime() : now + 7 * 24 * 60 * 60 * 1000,
      status: 'draft',
      notes: quoteNotes.trim() || undefined,
      createdBy: session?.username ?? 'unknown',
      createdAt: now,
      updatedAt: now,
    });
    setShowQuoteModal(false);
    alert('ဈေးနှုန်းစာရင်း ' + quoteNo + ' ထုတ်ပြီး');
  };

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  // Normal checkout
  const handleCheckout = async () => {
    if (cart.length === 0 || isProcessing) return;
    // Conversion guard (R4): re-read the quotation before any write.
    if (pendingConversion) {
      const q = await db.quotations.get(pendingConversion.quotationId);
      if (!q || q.status === 'converted') {
        alert('ဤဈေးနှုန်းစာရင်းကို အသုံးပြုပြီးဖြစ်သည် — အသစ်ထုတ်ပေးပါ။');
        setPendingConversion(null);
        return;
      }
    }
    // Snapshot pre-check (R5): from live-query stocks, no writes.
    const productById: Record<string, Product | undefined> = {};
    for (const p of allProducts || []) productById[p.id!] = p;
    const needs = expandDeductions(cart, (id: string) => productById[id]);
    for (const need of needs) {
      const p = productById[need.productId];
      if (!p || p.stock < need.amount) { alert(`"${need.label}" လက်ကျန် မလုံလောက်ပါ။`); return; }
    }
    setIsProcessing(true);
    try {
      // Check + sale + deductions + customer + conversion share ONE
      // transaction (R5): a failed in-transaction check rolls the
      // whole sale back, so no compensation write is needed.
      await db.transaction('rw', db.products, db.sales, db.customers, db.quotations, async () => {
        for (const need of needs) {
          const p = await db.products.get(need.productId);
          if (!p || p.stock < need.amount) { alert(`"${need.label}" လက်ကျန် မလုံလောက်ပါ။`); throw new Error('STOCK_CHECK_FAILED'); }
        }
        const saleId = await db.sales.add({
          items: cart, total, subtotal, taxAmount,
          discountAmount: txnDiscount, discountType, discountValue,
          tableId: modules.tables ? selectedTable?.id : undefined,
          tableName: modules.tables ? selectedTable?.name : undefined,
          orderType: modules.tables ? orderType : undefined,
          customerId: selectedCustomer?.id,
          pointsEarned, pointsRedeemed: redeemPoints,
          paymentMethod,
          kpayPhone: paymentMethod === 'kpay' ? kpayPhone : undefined,
          createdAt: Date.now(), synced: 0,
          createdBy: session?.username ?? 'unknown',
        });
        for (const need of needs) {
          const p = await db.products.get(need.productId);
          if (p) await db.products.update(need.productId, { stock: Math.max(0, roundQty(p.stock - need.amount)) });
        }
        if (currentCustomer?.id) {
          await db.customers.update(currentCustomer.id, {
            points: Math.max(0, (currentCustomer.points || 0) - redeemPoints) + pointsEarned,
            totalSpent: (currentCustomer.totalSpent || 0) + total,
          });
        }
        if (pendingConversion) {
          const q = await db.quotations.get(pendingConversion.quotationId);
          if (!q || q.status === 'converted') throw new Error('QUOTATION_CONVERTED');
          await db.quotations.update(pendingConversion.quotationId, { status: 'converted', convertedSaleId: String(saleId), updatedAt: Date.now() });
        }
      });
      setPendingConversion(null);
      setCheckoutDone(true);
    } catch (e) {
      if (e instanceof Error && e.message === 'STOCK_CHECK_FAILED') {
        // Stock alert already shown inside the transaction.
      } else if (e instanceof Error && e.message === 'QUOTATION_CONVERTED') {
        alert('ဤဈေးနှုန်းစာရင်းကို အသုံးပြုပြီးဖြစ်သည် — အသစ်ထုတ်ပေးပါ။');
        setPendingConversion(null);
      } else {
        alert('သိမ်းဆည်းမှု မအောင်မြင်ပါ — ထပ်ကြိုးစားပါ');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Credit (အကြွေး) checkout
  const handleCreditCheckout = async () => {
    if (cart.length === 0 || isProcessing) return;
    if (!newCustomerName && !currentCustomer) { alert('ဝယ်သူအမည် ဖြည့်ပါ'); return; }
    const name = currentCustomer?.name || newCustomerName;
    const phone = currentCustomer?.phone || newCustomerPhone;
    // Conversion guard (R4): re-read the quotation before any write.
    if (pendingConversion) {
      const q = await db.quotations.get(pendingConversion.quotationId);
      if (!q || q.status === 'converted') {
        alert('ဤဈေးနှုန်းစာရင်းကို အသုံးပြုပြီးဖြစ်သည် — အသစ်ထုတ်ပေးပါ။');
        setPendingConversion(null);
        return;
      }
    }
    // Snapshot pre-check (R5): from live-query stocks, no writes.
    const productById: Record<string, Product | undefined> = {};
    for (const p of allProducts || []) productById[p.id!] = p;
    const needs = expandDeductions(cart, (id: string) => productById[id]);
    for (const need of needs) {
      const p = productById[need.productId];
      if (!p || p.stock < need.amount) { alert(`"${need.label}" လက်ကျန် မလုံလောက်ပါ။`); return; }
    }
    setIsProcessing(true);
    try {
      // Check + credit + deductions + conversion share ONE
      // transaction (R5): a failed in-transaction check rolls the
      // whole credit back, so no compensation write is needed. No
      // customer write exists in the v2.0 credit flow; none is added.
      await db.transaction('rw', db.products, db.credits, db.quotations, async () => {
        for (const need of needs) {
          const p = await db.products.get(need.productId);
          if (!p || p.stock < need.amount) { alert(`"${need.label}" လက်ကျန် မလုံလောက်ပါ။`); throw new Error('STOCK_CHECK_FAILED'); }
        }
        // total already includes taxAmount (shared total computation)
        const creditId = await db.credits.add({
          customerId: currentCustomer?.id,
          customerName: name,
          customerPhone: phone,
          items: cart, total, paidAmount: 0,
          creditType: 'sale',
          status: 'open',
          createdAt: Date.now(),
          createdBy: session?.username ?? 'unknown',
          synced: 0,
        });
        for (const need of needs) {
          const p = await db.products.get(need.productId);
          if (p) await db.products.update(need.productId, { stock: Math.max(0, roundQty(p.stock - need.amount)) });
        }
        if (pendingConversion) {
          const q = await db.quotations.get(pendingConversion.quotationId);
          if (!q || q.status === 'converted') throw new Error('QUOTATION_CONVERTED');
          await db.quotations.update(pendingConversion.quotationId, { status: 'converted', convertedSaleId: String(creditId), updatedAt: Date.now() });
        }
      });
      setPendingConversion(null);
      setCheckoutDone(true);
    } catch (e) {
      if (e instanceof Error && e.message === 'STOCK_CHECK_FAILED') {
        // Stock alert already shown inside the transaction.
      } else if (e instanceof Error && e.message === 'QUOTATION_CONVERTED') {
        alert('ဤဈေးနှုန်းစာရင်းကို အသုံးပြုပြီးဖြစ်သည် — အသစ်ထုတ်ပေးပါ။');
        setPendingConversion(null);
      } else {
        alert('သိမ်းဆည်းမှု မအောင်မြင်ပါ — ထပ်ကြိုးစားပါ');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const resetCart = () => {
    setCart([]); setSelectedCustomer(null); setDiscountValue(0); setRedeemPoints(0);
    setIsCheckoutOpen(false); setCheckoutDone(false); setIsCartOpen(false);
    setIsCreditMode(false); setNewCustomerName(''); setNewCustomerPhone('');
    setSelectedTable(null); setOrderType('takeaway'); setEditQuotation(null); setPendingConversion(null);
  };

  // ── Cart Panel ─────────────────────────────────────────────
  const CartPanel = () => (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-[#2C2420]/5 flex items-center justify-between">
        <h2 className="font-display italic text-lg text-[#2C2420]">
          {isCreditMode ? '🟡 အကြွေး' : `အော်ဒါ (${cartCount})`}
        </h2>
        <div className="flex items-center gap-2">
          {cart.length > 0 && (
            <button onClick={() => setCart([])} className="text-[9px] font-black uppercase tracking-widest opacity-30 hover:opacity-100">ဖျက်</button>
          )}
          <button onClick={() => {
            if (editQuotation) { setShowQuoteModal(true); return; }
            setQuoteCustomerName(currentCustomer?.name ?? '');
            setQuotePhone(currentCustomer?.phone ?? '');
            setQuoteNotes('');
            const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
            const pad = (n: number) => String(n).padStart(2, '0');
            setQuoteValidUntil(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()));
            setShowQuoteModal(true);
          }} className="p-1.5 rounded-lg hover:bg-[#2C2420]/5" style={{ color: 'var(--gold)' }} title="ဈေးနှုန်းစာရင်း ထုတ်မည်">
            <FileText size={16} className="opacity-70" />
          </button>
          <button onClick={() => setIsCartOpen(false)} className="lg:hidden p-1.5 hover:bg-[#2C2420]/5 rounded-lg">
            <X size={16} className="opacity-40" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {cart.length === 0 ? (
          <div className="h-32 flex flex-col items-center justify-center opacity-10">
            <ScanLine size={36} className="mb-2" />
            <p className="text-sm italic font-display">ပစ္စည်းရွေးပါ</p>
          </div>
        ) : cart.map(item => (
          <div key={item.lineKey ?? item.productId} className="space-y-2">
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--ink)' }}>{item.name}</div>
                  {item.isGift && <span className="text-[7px] font-black px-1.5 py-0.5 rounded shrink-0 bg-[#C5A880] text-[#2C2420]">FOC</span>}
                </div>
                {item.modifiers && item.modifiers.length > 0 && (
                  <div className="text-[9px] font-bold" style={{ color: 'var(--ink2)' }}>{item.modifiers.map(m => m.optionName).join(' · ')}</div>
                )}
                {item.area && (
                  <div className="text-[9px] font-bold" style={{ color: 'var(--ink2)' }}>{item.area.widthFt} ft × {item.area.lengthFt} ft = {item.area.sqFt} sq ft @ {item.area.ratePerSqFt.toLocaleString()}/sq ft</div>
                )}
                {modules.recipe && !item.isBatch && (item.modifiers?.length || (lineProduct(item)?.modifierGroups ?? []).length > 0) && (
                  <button type="button" onClick={() => openPickerForLine(item.lineKey ?? item.productId)} className="text-[9px] font-black underline text-left" style={{ color: 'var(--gold)' }}>ရွေးချယ်မှု ပြင်မည်</button>
                )}
                {modules.service && item.area && (
                  <button type="button" onClick={() => openAreaEdit(item.lineKey ?? item.productId)} className="text-[9px] font-black underline text-left" style={{ color: 'var(--gold)' }}>Area ပြင်မည်</button>
                )}
                {item.area ? (
                <span className="text-[10px] font-mono font-black" style={{ color: 'var(--ink2)' }}>{item.price.toLocaleString()} MMK</span>
              ) : editingPrice === (item.lineKey ?? item.productId) ? (
                <input type="number" autoFocus defaultValue={item.price}
                  className="w-24 text-[10px] font-mono font-black rounded-lg px-2 py-0.5 focus:outline-none"
                  style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--gold)' }}
                  onBlur={e => { updateCartPrice(item.lineKey ?? item.productId, parseFloat(e.target.value)); setEditingPrice(null); }}
                  onKeyDown={e => { if (e.key === 'Enter') { updateCartPrice(item.lineKey ?? item.productId, parseFloat((e.target as HTMLInputElement).value)); setEditingPrice(null); } }} />
              ) : (
                <button type="button" onClick={() => setEditingPrice(item.lineKey ?? item.productId)}
                  className="flex items-center gap-1 text-[10px] font-mono font-black hover:underline transition-opacity group/price text-left"
                  style={{ color: 'var(--ink2)' }}>
                  {item.price.toLocaleString()} MMK
                  <span className="opacity-0 group-hover/price:opacity-50 text-[8px]">✎</span>
                </button>
              )}
              </div>
              <div className="font-mono font-black text-sm text-[#2C2420] shrink-0">
                {((item.price - item.discountAmount) * item.quantity).toLocaleString()}
              </div>
            </div>
            {/* Below-cost warning */}
            {(() => {
              const prod = (allProducts || []).find(p => p.id === (item.isBatch ? item.productId.replace('_batch', '') : item.productId));
              if (prod && !item.area && item.price > 0 && item.price < prod.cost) {
                return (
                  <div className="flex items-center gap-1 text-[8px] font-bold text-red-500 px-1">
                    ⚠ ဝယ်ဈေး ({prod.cost.toLocaleString()}) ထက် နည်းသည် — အရှုံး
                  </div>
                );
              }
              if (item.price === 0 && !item.productId.startsWith('svc_')) {
                return <div className="text-[8px] font-bold text-amber-500 px-1">⚠ ဈေးနှုန်း မသတ်မှတ်ရသေး</div>;
              }
              return null;
            })()}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 bg-[#2C2420]/5 rounded-lg p-1">
                <button disabled={!!item.area} onClick={() => updateQuantity(item.lineKey ?? item.productId, -(modules.units && lineProduct(item)?.allowDecimal && !item.isBatch ? 0.5 : 1))} className="p-1 hover:bg-white rounded-md disabled:opacity-30"><Minus size={10} /></button>
                {modules.units && lineProduct(item)?.allowDecimal && !item.isBatch && !item.area ? (
                  <input key={(item.lineKey ?? item.productId) + ':' + item.quantity} type="number" step="0.001" inputMode="decimal" defaultValue={formatQty(item.quantity)}
                    className="w-14 text-center font-mono text-xs font-black bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    onBlur={e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) updateQuantityTo(item.lineKey ?? item.productId, v); }}
                    onKeyDown={e => { if (e.key === 'Enter') { const v = parseFloat((e.target as HTMLInputElement).value); if (Number.isFinite(v)) updateQuantityTo(item.lineKey ?? item.productId, v); (e.target as HTMLInputElement).blur(); } }} />
                ) : (
                  <span className="w-6 text-center font-mono text-xs font-black">{(() => { const prod = lineProduct(item); return formatQty(item.quantity) + (!item.isBatch && modules.units && prod?.sellUnit ? ' ' + prod.sellUnit : ''); })()}</span>
                )}
                <button disabled={!!item.area} onClick={() => updateQuantity(item.lineKey ?? item.productId, (modules.units && lineProduct(item)?.allowDecimal && !item.isBatch ? 0.5 : 1))} className="p-1 hover:bg-white rounded-md disabled:opacity-30"><Plus size={10} /></button>
              </div>
              <div className="flex items-center gap-1 bg-[#2C2420]/5 rounded-lg p-1 flex-1">
                <Tag size={9} className="opacity-30 shrink-0" />
                <input type="text" inputMode="numeric" pattern="[0-9]*" disabled={!canDiscount || item.isGift}
                  className="w-16 bg-transparent text-sm font-black focus:outline-none text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                  value={item.discountValue || ''} placeholder="0"
                  onChange={e => { const v = e.target.value.replace(/[^0-9.]/g,''); updateItemDiscount(item.lineKey ?? item.productId, item.discountType, parseFloat(v) || 0); }}
                />
                <button disabled={!canDiscount} onClick={() => updateItemDiscount(item.lineKey ?? item.productId, item.discountType === 'percent' ? 'fixed' : 'percent', item.discountValue)}
                  className="text-[8px] font-black bg-white px-1 py-0.5 rounded disabled:opacity-40">
                  {item.discountType === 'percent' ? '%' : 'Ks'}
                </button>
              </div>
              <button onClick={() => toggleItemGift(item.lineKey ?? item.productId)} title="လက်ဆောင် (FOC)" disabled={!canDiscount}
                className={`p-1.5 rounded-lg disabled:opacity-40 ${item.isGift ? 'bg-[#C5A880] text-[#2C2420]' : 'text-[#8B6B4F] hover:bg-[#C5A880]/20'}`}>
                <Gift size={11} />
              </button>
              <button onClick={() => updateQuantity(item.lineKey ?? item.productId, -item.quantity)} className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg">
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Totals */}
      <div className={`p-4 text-[#FDFCF8] space-y-3 ${isCreditMode ? 'bg-amber-700' : 'bg-[#2C2420]'}`}>
        {grossTotal > 0 && (
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between opacity-60">
              <span>စုစုပေါင်း</span><span className="font-mono">{grossTotal.toLocaleString()}</span>
            </div>
            {totalItemDiscount > 0 && (
              <div className="flex justify-between text-emerald-400">
                <span>လျှော့</span><span className="font-mono">-{totalItemDiscount.toLocaleString()}</span>
              </div>
            )}
            {!isCreditMode && (
              <>
                <div className="flex items-center justify-between pt-1 border-t border-white/10">
                  <span className="opacity-60 flex items-center gap-1"><Percent size={10}/> ဘောက်ချာ</span>
                  <div className="flex gap-1">
                    <input type="text" inputMode="numeric" pattern="[0-9]*" disabled={!canDiscount} className="w-24 bg-white/10 rounded-lg px-3 py-2 text-sm font-mono font-black text-right focus:outline-none focus:bg-white/20 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                      value={discountValue || ''} placeholder="0"
                      onChange={e => { const v = e.target.value.replace(/[^0-9.]/g,''); setDiscountValue(parseFloat(v) || 0); }} />
                    <button disabled={!canDiscount} onClick={() => setDiscountType(dt => dt === 'percent' ? 'fixed' : 'percent')}
                      className="bg-white/10 hover:bg-white/20 px-1.5 rounded text-[9px] font-black disabled:opacity-40">
                      {discountType === 'percent' ? '%' : 'Ks'}
                    </button>
                  </div>
                </div>
                {txnDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>ဘောက်ချာ လျှော့</span><span className="font-mono">-{txnDiscount.toLocaleString()}</span>
                  </div>
                )}
                {currentCustomer && currentCustomer.points > 0 && (
                  <div className="flex items-center justify-between pt-1 border-t border-white/10">
                    <span className="text-[#C5A880] flex items-center gap-1"><Gift size={10}/> မှတ် ({maxRedeem})</span>
                    <input type="number" min={0} max={maxRedeem}
                      className="w-14 bg-white/10 rounded px-2 py-1 text-[10px] font-mono text-right focus:outline-none"
                      value={redeemPoints || ''} placeholder="0"
                      onChange={e => setRedeemPoints(Math.min(maxRedeem, Math.max(0, parseInt(e.target.value) || 0)))} />
                  </div>
                )}
                {pointsDiscount > 0 && (
                  <div className="flex justify-between text-[#C5A880]">
                    <span>မှတ်ကြေး</span><span className="font-mono">-{pointsDiscount.toLocaleString()}</span>
                  </div>
                )}
              </>
            )}
            {taxAmount > 0 && (
              <div className="flex justify-between">
                <span>အခွန်</span><span className="font-mono">{taxAmount.toLocaleString()}</span>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-between items-baseline pt-1">
          <span className="font-display italic text-xl">{isCreditMode ? 'အကြွေးပမာဏ' : 'ကျသင့်ငွေ'}</span>
          <span className="font-mono text-2xl font-black text-[#C5A880]">{total.toLocaleString()}</span>
        </div>

        {/* Mode toggle + Checkout buttons */}
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setIsCreditMode(false)}
              className={`py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] transition-colors ${
                !isCreditMode ? 'bg-[#C5A880] text-[#2C2420]' : 'bg-white/10 text-white/60 hover:bg-white/20'
              }`}
            >
              ငွေချေမည်
            </button>
            <button
              onClick={() => setIsCreditMode(true)}
              className={`py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] transition-colors flex items-center justify-center gap-1 ${
                isCreditMode ? 'bg-amber-400 text-amber-900' : 'bg-white/10 text-white/60 hover:bg-white/20'
              }`}
            >
              <BookOpen size={12}/> အကြွေး
            </button>
          </div>
          <button
            disabled={cart.length === 0}
            onClick={() => setIsCheckoutOpen(true)}
            className={`w-full py-3 rounded-xl font-black uppercase tracking-widest text-sm disabled:opacity-30 transition-colors ${
              isCreditMode
                ? 'bg-amber-400 text-amber-900 hover:bg-amber-300'
                : 'bg-white/90 text-[#2C2420] hover:bg-white'
            }`}
          >
            {isCreditMode ? 'အကြွေး မှတ်မည်' : 'ဆက်လုပ်မည်'}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100vh-60px)] lg:h-[calc(100vh-2rem)] gap-4 overflow-hidden -m-4 md:-m-6 lg:-m-8">

      {/* Product area */}
      <div className="flex-1 flex flex-col overflow-hidden p-3">
        {/* Top bar */}
        <div className="flex gap-2 mb-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 opacity-30" size={16} />
            <input type="text" placeholder="ရှာဖွေပါ..."
              className="w-full bg-white border border-[#2C2420]/10 rounded-xl py-3 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#8B6B4F]/20 shadow-sm"
              value={search} onChange={e => setSearch(e.target.value)} autoFocus />
          </div>
          {/* Service item button */}
          {modules.service && (<button onClick={() => { clearSvcForm(); setServiceModal(true); }}
            className="px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest shrink-0"
            style={{ background: 'var(--gold-dim)', color: 'var(--gold)' }}
            title="Service ထည့်မည်">
            + Svc
          </button>
          )}
          {/* Camera scan button */}
          <button onClick={() => setIsScannerOpen(true)} title="Barcode Scan"
            className="flex items-center justify-center px-3 py-3 rounded-xl border border-[#2C2420]/10 bg-white text-[#2C2420]/50 hover:text-[#8B6B4F] hover:border-[#8B6B4F]/40 transition-colors shadow-sm shrink-0">
            <Camera size={18} />
          </button>
          {modules.tables && (<button type="button" onClick={() => setShowTableModal(true)}
            className="flex items-center gap-1.5 px-3 py-3 rounded-xl text-[10px] font-black shrink-0 border"
            style={selectedTable ? { background: 'var(--gold-dim)', color: 'var(--gold)', borderColor: 'transparent' } : { borderColor: 'var(--line)', color: 'var(--ink2)' }}>
            {selectedTable ? selectedTable.name : 'စားပွဲ မရွေးထား'}
            <ChevronDown size={10} />
          </button>
          )}
          <button onClick={() => setIsCustomerModalOpen(true)}
            className={`flex items-center gap-2 px-3 py-3 rounded-xl border transition-colors shadow-sm shrink-0 ${
              selectedCustomer ? 'bg-[#2C2420] text-[#FDFCF8] border-[#2C2420]' : 'bg-white border-[#2C2420]/10 text-[#2C2420]'
            }`}>
            <User size={16} className={selectedCustomer ? 'text-[#C5A880]' : 'opacity-40'} />
            <span className="text-xs font-bold hidden sm:block max-w-[80px] truncate">
              {currentCustomer?.name || 'ဝယ်သူ'}
            </span>
          </button>
          {/* Logout button — visible on desktop */}
          <button onClick={logout} title="ထွက်မည်"
            className="hidden lg:flex items-center gap-1.5 px-3 py-3 rounded-xl border border-[#2C2420]/10 bg-white text-[#2C2420]/40 hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-colors shadow-sm">
            <LogOut size={16} />
          </button>
        </div>

        {/* Product grid */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
            {filteredProducts.map(p => (
              <ProductCard key={p.id} product={p} maxServings={maxServingsFor(p, allProducts)} unitsOn={modules.units} onAdd={addToCart} onAddBatch={addBatch} />
            ))}
            {filteredProducts.length === 0 && (
              <div className="col-span-4 py-20 text-center opacity-20 italic font-display text-xl">ပစ္စည်းမတွေ့ပါ</div>
            )}
          </div>
        </div>
      </div>

      {/* Desktop cart */}
      <div className="hidden lg:flex w-[440px] bg-white border-l border-[#2C2420]/10 flex-col">
        <CartPanel />
      </div>

      {/* Mobile cart button */}
      {!isCartOpen && (
        <button onClick={() => setIsCartOpen(true)}
          className="lg:hidden fixed bottom-6 right-6 z-10 bg-[#2C2420] text-[#FDFCF8] rounded-2xl px-4 py-3 flex items-center gap-2 shadow-xl">
          <ShoppingCart size={18} />
          {cartCount > 0 && <span className="font-mono font-black text-sm">{cartCount}</span>}
          {total > 0 && <span className="font-mono text-[#C5A880] font-black text-sm">{total.toLocaleString()}</span>}
        </button>
      )}

      {/* Mobile cart drawer */}
      {isCartOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setIsCartOpen(false)} />
          <div className="relative bg-white rounded-t-3xl h-[80vh] flex flex-col"><CartPanel /></div>
        </div>
      )}

      {/* Customer modal */}
      <Modal open={isCustomerModalOpen} onClose={() => setIsCustomerModalOpen(false)}>
        <div className="p-5">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-display italic text-xl text-[#2C2420]">ဝယ်သူရွေးချယ်ရန်</h2>
            <button onClick={() => setIsCustomerModalOpen(false)} className="p-1.5 hover:bg-[#2C2420]/5 rounded-full"><X size={20} /></button>
          </div>
          <div className="relative mb-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 opacity-30" size={14} />
            <input type="text" placeholder="ရှာဖွေပါ..."
              className="w-full bg-[#2C2420]/5 border-none rounded-xl py-3 pl-9 pr-4 text-sm focus:ring-2 focus:ring-[#8B6B4F]/20"
              value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} />
          </div>
          <div className="max-h-60 overflow-y-auto space-y-2 mb-4">
            <button onClick={() => { setSelectedCustomer(null); setIsCustomerModalOpen(false); }}
              className="w-full text-left p-3 rounded-xl border border-dashed border-[#2C2420]/20 hover:bg-[#2C2420]/5 flex items-center gap-3">
              <X size={16} className="opacity-30" /><span className="text-sm font-bold text-[#2C2420]/50 italic">သာမန်ဝယ်သူ</span>
            </button>
            {filteredCustomers.map(c => (
              <button key={c.id}
                onClick={() => { setSelectedCustomer(c); setIsCustomerModalOpen(false); }}
                className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center gap-3 ${
                  selectedCustomer?.id === c.id ? 'bg-[#2C2420] border-[#2C2420] text-[#FDFCF8]' : 'bg-white border-[#2C2420]/5 hover:border-[#8B6B4F]'
                }`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-sm ${
                  selectedCustomer?.id === c.id ? 'bg-[#C5A880] text-[#2C2420]' : 'bg-[#2C2420]/5'
                }`}>{c.name[0]}</div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm truncate">{c.name}</div>
                  <div className="text-[9px] opacity-50">{c.phone} · {c.points} pts</div>
                </div>
              </button>
            ))}
          </div>
          <button onClick={() => { setIsCustomerModalOpen(false); setIsNewCustomerModalOpen(true); }}
            className="w-full py-3 bg-[#2C2420] text-[#FDFCF8] rounded-xl font-black uppercase tracking-widest text-xs hover:bg-[#8B6B4F]">
            + ဝယ်သူအသစ်
          </button>
        </div>
      </Modal>

      {/* New Customer modal */}
      <Modal open={isNewCustomerModalOpen} onClose={() => setIsNewCustomerModalOpen(false)}>
        <div className="p-5">
          <div className="flex justify-between items-center mb-5">
            <h2 className="font-display italic text-xl text-[#2C2420]">ဝယ်သူအသစ်</h2>
            <button onClick={() => setIsNewCustomerModalOpen(false)} className="p-1.5 hover:bg-[#2C2420]/5 rounded-full"><X size={20} /></button>
          </div>
          <form onSubmit={async e => {
            e.preventDefault();
            const id = await db.customers.add({
              name: newCustomerName, phone: newCustomerPhone,
              customerId: `CUST-${Date.now().toString().slice(-6)}`,
              points: 0, totalSpent: 0, createdAt: Date.now(),
            });
            const c = await db.customers.get(id);
            if (c) setSelectedCustomer(c);
            setNewCustomerName(''); setNewCustomerPhone('');
            setIsNewCustomerModalOpen(false);
          }} className="space-y-4">
            <div>
              <label className="text-[9px] font-black uppercase tracking-widest opacity-40 mb-2 block">အမည်</label>
              <input type="text" required value={newCustomerName} onChange={e => setNewCustomerName(e.target.value)}
                className="w-full bg-[#2C2420]/5 border-none rounded-xl py-3 px-4 focus:ring-2 focus:ring-[#8B6B4F]/20" />
            </div>
            <div>
              <label className="text-[9px] font-black uppercase tracking-widest opacity-40 mb-2 block">ဖုန်း</label>
              <input type="tel" required value={newCustomerPhone} onChange={e => setNewCustomerPhone(e.target.value)}
                placeholder="09..." className="w-full bg-[#2C2420]/5 border-none rounded-xl py-3 px-4 focus:ring-2 focus:ring-[#8B6B4F]/20" />
            </div>
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setIsNewCustomerModalOpen(false)}
                className="flex-1 py-3 border border-[#2C2420]/10 rounded-xl font-black uppercase tracking-widest text-xs">မလုပ်ပါ</button>
              <button type="submit"
                className="flex-1 py-3 bg-[#2C2420] text-[#FDFCF8] rounded-xl font-black uppercase tracking-widest text-xs hover:bg-[#8B6B4F]">သွင်းမည်</button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Checkout / Credit modal */}
      <Modal open={isCheckoutOpen} onClose={() => !checkoutDone && setIsCheckoutOpen(false)}>
        <div className="p-5">
          {!checkoutDone ? (
            isCreditMode ? (
              /* ── Credit (အကြွေး) checkout ── */
              <>
                <div className="flex justify-between items-center mb-5">
                  <h2 className="font-display italic text-xl text-amber-700">အကြွေး မှတ်မည်</h2>
                  <button onClick={() => setIsCheckoutOpen(false)} className="p-1.5 hover:bg-[#2C2420]/5 rounded-full"><X size={20} /></button>
                </div>
                {!currentCustomer && (
                  <div className="space-y-3 mb-5">
                    <p className="text-xs font-bold opacity-50">ဝယ်သူအမည် ထည့်ပါ (မဖြစ်မနေ)</p>
                    <input type="text" placeholder="ဝယ်သူအမည်" value={newCustomerName} onChange={e => setNewCustomerName(e.target.value)}
                      className="w-full bg-[#2C2420]/5 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30" />
                    <input type="tel" placeholder="ဖုန်းနံပါတ် (09...)" value={newCustomerPhone} onChange={e => setNewCustomerPhone(e.target.value)}
                      className="w-full bg-[#2C2420]/5 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/30" />
                  </div>
                )}
                {currentCustomer && (
                  <div className="bg-amber-50 rounded-xl p-4 mb-5 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-amber-200 flex items-center justify-center font-black text-amber-800">{currentCustomer.name[0]}</div>
                    <div>
                      <div className="font-bold text-sm">{currentCustomer.name}</div>
                      <div className="text-[10px] opacity-50">{currentCustomer.phone}</div>
                    </div>
                  </div>
                )}
                {modules.tables && (selectedTable || orderType !== 'takeaway') && (
                  <div className="text-[10px] font-bold mb-3 px-1" style={{ color: 'var(--ink2)' }}>
                    {selectedTable ? selectedTable.name + ' · ' : ''}{orderType === 'dine-in' ? 'ဆိုင်မှာစား' : orderType === 'takeaway' ? 'ယူသွားမည်' : 'ပို့ဆောင်မည်'}
                  </div>
                )}
                <div className="bg-amber-50 rounded-xl p-4 mb-5">
                  <div className="flex justify-between items-baseline">
                    <span className="font-display italic text-lg text-amber-700">အကြွေးပမာဏ</span>
                    <span className="font-mono text-2xl font-black text-amber-800">{total.toLocaleString()} MMK</span>
                  </div>
                  <p className="text-xs text-amber-600 mt-2 font-bold">⚠️ ပစ္စည်းများကို ထုတ်ပေးမည်၊ ငွေကိုနောက်မှ ရယူမည်</p>
                </div>
                <button onClick={handleCreditCheckout} disabled={(!newCustomerName && !currentCustomer) || isProcessing}
                  className="w-full py-4 bg-amber-600 text-white rounded-xl font-black uppercase tracking-widest hover:bg-amber-700 transition-colors disabled:opacity-40">
                  အကြွေး မှတ်ပြီး ထုတ်မည်
                </button>
              </>
            ) : (
              /* ── Normal checkout ── */
              <>
                <div className="flex justify-between items-center mb-5">
                  <h2 className="font-display italic text-xl text-[#2C2420]">ငွေချေမှု</h2>
                  <button onClick={() => setIsCheckoutOpen(false)} className="p-1.5 hover:bg-[#2C2420]/5 rounded-full"><X size={20} /></button>
                </div>

                {/* Order type */}
                {modules.tables && (
                <div className="grid grid-cols-3 gap-2 mb-5">
                  <button type="button" onClick={() => setOrderType('dine-in')}
                    className="py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest border"
                    style={orderType === 'dine-in' ? { background: 'var(--gold)', color: 'var(--ink)', borderColor: 'transparent' } : { borderColor: 'var(--line)', color: 'var(--ink)' }}>
                    ဆိုင်မှာစား
                  </button>
                  <button type="button" onClick={() => setOrderType('takeaway')}
                    className="py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest border"
                    style={orderType === 'takeaway' ? { background: 'var(--gold)', color: 'var(--ink)', borderColor: 'transparent' } : { borderColor: 'var(--line)', color: 'var(--ink)' }}>
                    ယူသွားမည်
                  </button>
                  <button type="button" onClick={() => setOrderType('delivery')}
                    className="py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest border"
                    style={orderType === 'delivery' ? { background: 'var(--gold)', color: 'var(--ink)', borderColor: 'transparent' } : { borderColor: 'var(--line)', color: 'var(--ink)' }}>
                    ပို့ဆောင်မည်
                  </button>
                </div>
                )}

                {/* Payment methods: Cash, KPay, Card */}
                <div className="grid grid-cols-3 gap-2 mb-5">
                  {([
                    { id: 'cash', label: 'ငွေသား', icon: <Banknote size={22} /> },
                    { id: 'kpay', label: 'KPay', icon: <Smartphone size={22} /> },
                    { id: 'card', label: 'ကတ်', icon: <CreditCard size={22} /> },
                  ] as const).map(m => (
                    <button key={m.id} onClick={() => setPaymentMethod(m.id)}
                      className={`flex flex-col items-center gap-2 p-3 rounded-xl border-2 transition-colors ${
                        paymentMethod === m.id ? 'border-[#2C2420] bg-[#2C2420] text-[#FDFCF8]' : 'border-[#2C2420]/10 hover:border-[#8B6B4F]'
                      }`}>
                      <span className={paymentMethod === m.id ? 'text-[#C5A880]' : 'opacity-40'}>{m.icon}</span>
                      <span className="font-black uppercase tracking-widest text-[9px]">{m.label}</span>
                    </button>
                  ))}
                </div>

                {/* KPay info strip */}
                {paymentMethod === 'kpay' && (
                  <button onClick={() => setIsKPayModalOpen(true)}
                    className="w-full mb-4 bg-green-50 border border-green-200 rounded-xl p-3 flex items-center gap-3 hover:bg-green-100 transition-colors">
                    <Smartphone size={20} className="text-green-600 shrink-0" />
                    <div className="text-left flex-1 min-w-0">
                      <div className="text-xs font-black text-green-700 truncate">{kpayPhone || 'KPay ဖုန်းနံပါတ် မသတ်မှတ်ရသေးပါ'}</div>
                      {kpayName && <div className="text-[9px] text-green-600">{kpayName}</div>}
                    </div>
                    <span className="text-[9px] font-black text-green-600 uppercase tracking-widest shrink-0">QR ကြည့်မည် →</span>
                  </button>
                )}

                <div className="bg-[#2C2420]/5 rounded-xl p-4 mb-5">
                  <div className="flex justify-between items-baseline">
                    <span className="font-display italic text-lg opacity-60">ကျသင့်ငွေ</span>
                    <span className="font-mono text-2xl font-black text-[#2C2420]">{total.toLocaleString()} MMK</span>
                  </div>
                  {currentCustomer && (
                    <div className="mt-3 pt-3 border-t border-[#2C2420]/10 flex justify-between text-xs">
                      <span className="opacity-60">{currentCustomer.name}</span>
                      <span className="font-black text-emerald-600">+{pointsEarned} မှတ်</span>
                    </div>
                  )}
                </div>
                <button onClick={handleCheckout} disabled={isProcessing}
                  className="w-full py-4 bg-[#2C2420] text-[#FDFCF8] rounded-xl font-black uppercase tracking-widest hover:bg-[#8B6B4F] transition-colors disabled:opacity-40">
                  အတည်ပြုမည်
                </button>
              </>
            )
          ) : (
            /* ── Success screen ── */
            <div className="text-center py-4 space-y-5">
              <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto text-3xl ${isCreditMode ? 'bg-amber-100' : 'bg-emerald-100'}`}>
                {isCreditMode ? '📒' : '✓'}
              </div>
              <div>
                <h2 className="font-display italic text-2xl text-[#2C2420]">
                  {isCreditMode ? 'အကြွေး မှတ်ပြီးပါပြီ' : 'ငွေချေမှု အောင်မြင်သည်'}
                </h2>
                <p className="text-sm opacity-50 mt-1 font-mono">{total.toLocaleString()} MMK</p>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                {modules.recipe && cart.some(i => (i.recipeSnapshot ?? []).length > 0 && !i.area) && (
                  <button onClick={() => { printKitchenTicket({ items: cart, tableName: selectedTable?.name, orderType, createdBy: session?.username ?? 'unknown' }); }}
                    className="w-full py-3.5 bg-[#2C2420] text-[#FDFCF8] rounded-xl font-black uppercase tracking-widest text-sm flex items-center justify-center gap-2 hover:bg-[#8B6B4F]">
                    <Printer size={16} /> မီးဖိုချောင် လက်မှတ်ထုတ်မည်
                  </button>
                )}
                {!isCreditMode && (
                  <button onClick={() => {
                    printReceipt({ items: cart, total, subtotal, taxAmount, tableName: selectedTable?.name, orderType, discountAmount: txnDiscount + pointsDiscount, pointsEarned, pointsRedeemed: redeemPoints, paymentMethod, kpayPhone, customerName: currentCustomer?.name, createdBy: session?.username ?? 'unknown' });
                    resetCart();
                  }} className="w-full py-3.5 bg-[#2C2420] text-[#FDFCF8] rounded-xl font-black uppercase tracking-widest text-sm flex items-center justify-center gap-2 hover:bg-[#8B6B4F]">
                    <Printer size={16} /> ပြေစာထုတ်မည်
                  </button>
                )}
                <button onClick={resetCart}
                  className="w-full py-3 border border-[#2C2420]/10 rounded-xl font-black uppercase tracking-widest text-xs hover:bg-[#2C2420]/5">
                  ဆက်ရောင်းမည်
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Barcode Scanner */}
      <BarcodeScanner
        open={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

        {/* Modifier picker modal */}
        {pickerProduct && (
          <Modal open={true} onClose={() => { setPickerProduct(null); setPickerSelections({}); setPickerEditKey(null); }} title={pickerProduct.name}>
            <div className="space-y-4">
              {(pickerProduct.modifierGroups ?? []).map(g => (
                <div key={g.id} className="space-y-2">
                  <div className="text-[9px] font-black uppercase tracking-widest" style={{ color: 'var(--ink2)' }}>
                    {g.name} {g.required && <span className="text-red-500">· မဖြစ်မနေ</span>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {g.options.map(opt => {
                      const sel = (pickerSelections[g.id] ?? []).includes(opt.id);
                      return (
                        <button key={opt.id} type="button" onClick={() => togglePickerOption(g.id, opt.id, g.multi)}
                          className="px-3 py-2 rounded-xl text-[11px] font-black border"
                          style={sel ? { background: 'var(--gold)', color: 'var(--ink)', borderColor: 'transparent' } : { borderColor: 'var(--line)', color: 'var(--ink)' }}>
                          {opt.name}{opt.priceDelta > 0 ? ' +' + opt.priceDelta.toLocaleString() : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button
                disabled={(pickerProduct.modifierGroups ?? []).some(g => g.required && (pickerSelections[g.id] ?? []).length === 0)}
                onClick={confirmPickerAdd}
                className="w-full py-3 rounded-xl font-black text-xs uppercase tracking-widest disabled:opacity-40"
                style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
                {pickerEditKey ? 'ပြင်ဆင်မည်' : 'Cart ထည့်မည်'}
              </button>
            </div>
          </Modal>
        )}

        {/* Table picker modal */}
        {showTableModal && (
          <Modal open={true} onClose={() => setShowTableModal(false)} title="စားပွဲ ရွေးချယ်မည်">
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => { setSelectedTable(null); setShowTableModal(false); }}
                className="py-3 rounded-xl font-black text-xs border"
                style={selectedTable === null ? { background: 'var(--gold)', color: 'var(--ink)', borderColor: 'transparent' } : { borderColor: 'var(--line)', color: 'var(--ink)' }}>
                မရွေးထား
              </button>
              {(diningTables ?? []).map(t => (
                <button key={t.id} type="button" onClick={() => { setSelectedTable({ id: t.id!, name: t.name }); setShowTableModal(false); }}
                  className="py-3 rounded-xl font-black text-xs border"
                  style={selectedTable?.id === t.id ? { background: 'var(--gold)', color: 'var(--ink)', borderColor: 'transparent' } : { borderColor: 'var(--line)', color: 'var(--ink)' }}>
                  {t.name}
                </button>
              ))}
            </div>
          </Modal>
        )}

        {/* Quotation modal */}
        {showQuoteModal && (
          <Modal open={true} onClose={() => { setShowQuoteModal(false); setEditQuotation(null); }} title={editQuotation ? 'ဈေးနှုန်းစာရင်း ပြင်ဆင်မည်' : 'ဈေးနှုန်းစာရင်း ထုတ်မည်'}>
            <div className="space-y-3">
              <div className="text-[9px] font-black uppercase tracking-widest" style={{ color: 'var(--ink2)' }}>
                ပစ္စည်းလက်ကျန်ကို မလျှော့ပါ — ဈေးနှုန်းစာရင်းသာ ထုတ်ပေးသည်
              </div>
              <input value={quoteCustomerName} onChange={e => setQuoteCustomerName(e.target.value)} placeholder="ဝယ်သူ အမည်"
                className="w-full rounded-xl p-3 text-xs focus:outline-none"
                style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
              <input value={quotePhone} onChange={e => setQuotePhone(e.target.value)} placeholder="ဖုန်းနံပါတ်"
                className="w-full rounded-xl p-3 text-xs focus:outline-none"
                style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
              <div>
                <label className="text-[9px] uppercase font-black tracking-widest mb-1 block" style={{ color: 'var(--ink-light)' }}>သက်တမ်းကုန်ဆုံးရက်</label>
                <input type="date" value={quoteValidUntil} onChange={e => setQuoteValidUntil(e.target.value)}
                  className="w-full rounded-xl p-3 text-xs focus:outline-none"
                  style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
              </div>
              <textarea value={quoteNotes} onChange={e => setQuoteNotes(e.target.value)} placeholder="မှတ်ချက်"
                rows={2}
                className="w-full rounded-xl p-3 text-xs focus:outline-none resize-none"
                style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
              <div className="text-sm font-black" style={{ color: 'var(--ink)' }}>
                စုစုပေါင်း: {getTotals().total.toLocaleString()} MMK
              </div>
              <button onClick={handleQuoteSave} disabled={cart.length === 0}
                className="w-full py-3 rounded-xl font-black text-xs uppercase tracking-widest disabled:opacity-40"
                style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
                {editQuotation ? 'ပြင်ဆင်သိမ်းမည်' : 'ဈေးနှုန်းစာရင်း ထုတ်မည်'}
              </button>
            </div>
          </Modal>
        )}

      {/* KPay QR Modal */}
      <KPayModal
        open={isKPayModalOpen}
        onClose={() => setIsKPayModalOpen(false)}
        total={total}
        kpayPhone={kpayPhone}
        kpayName={kpayName}
        kpayQr={kpayQr}
        kpayQrFallback={kpayQrFallback}
      />

      {/* Service Item Modal */}
      {serviceModal && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => { clearSvcForm(); setServiceModal(false); }} />
          <div className="relative w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl border"
            style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <h3 className="font-display italic text-xl mb-4" style={{ color: 'var(--ink)' }}>Service ထည့်မည်</h3>
            <div className="space-y-3">
              <div>
                <label className="text-[9px] uppercase font-black tracking-widest mb-1.5 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>Service အမည်</label>
                <input autoFocus value={svcName} onChange={e => setSvcName(e.target.value)}
                  placeholder="ဥပမာ — ဆေးထိုးခ၊ ပြုပြင်ခ..."
                  className="w-full rounded-xl p-3 text-sm focus:outline-none"
                  style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }}
                  onKeyDown={e => { if (e.key === 'Enter') addServiceItem(); }} />
              </div>
              <div>
                <label className="text-[9px] uppercase font-black tracking-widest mb-1.5 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ဈေးနှုန်း (MMK)</label>
                <input type="number" value={svcPrice} onChange={e => setSvcPrice(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl p-3 font-mono font-black text-xl focus:outline-none"
                  style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }}
                  onKeyDown={e => { if (e.key === 'Enter') addServiceItem(); }} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[9px] uppercase font-black tracking-widest mb-1.5 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>အကျယ် (ပေ)</label>
                  <input type="number" step="0.01" inputMode="decimal" value={svcAreaWidth} onChange={e => setSvcAreaWidth(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl p-3 font-mono font-black focus:outline-none"
                    style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                </div>
                <div>
                  <label className="text-[9px] uppercase font-black tracking-widest mb-1.5 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>အလျား (ပေ)</label>
                  <input type="number" step="0.01" inputMode="decimal" value={svcAreaLength} onChange={e => setSvcAreaLength(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl p-3 font-mono font-black focus:outline-none"
                    style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                </div>
                <div>
                  <label className="text-[9px] uppercase font-black tracking-widest mb-1.5 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>နှုန်း (/sq ft)</label>
                  <input type="number" step="1" inputMode="decimal" value={svcAreaRate} onChange={e => setSvcAreaRate(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl p-3 font-mono font-black focus:outline-none"
                    style={{ background: 'var(--card2)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                </div>
              </div>
              {(() => {
                const w = parseFloat(svcAreaWidth) || 0; const l = parseFloat(svcAreaLength) || 0; const r = parseFloat(svcAreaRate) || 0;
                if (!(w > 0 && l > 0 && r > 0)) return null;
                const sq = Math.round(w * l * 100) / 100;
                return (<div className="text-xs font-bold text-center" style={{ color: 'var(--ink2)' }}>{sq} sq ft × {r.toLocaleString()} = {Math.round(sq * r).toLocaleString()} MMK</div>);
              })()}
              <div className="flex gap-3 pt-1">
                <button onClick={() => { clearSvcForm(); setServiceModal(false); }}
                  className="flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-xs border"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>မလုပ်ပါ</button>
                <button onClick={addServiceItem}
                  className="flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-xs"
                  style={{ background: 'var(--gold)', color: 'var(--ink)' }}>{svcEditKey ? 'ပြင်ဆင်မည်' : 'Cart ထည့်မည်'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}