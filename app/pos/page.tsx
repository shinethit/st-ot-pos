'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { db, type Product, type SaleItem, type Customer, type Credit, getSettings } from '@/lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Search, Plus, Minus, Trash2, CreditCard, Banknote, ScanLine,
  X, User, Percent, Tag, ChevronDown, Printer, Gift, ShoppingCart,
  Smartphone, BookOpen, LogOut, Camera,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import Image from 'next/image';
import { BarcodeScanner } from '@/components/BarcodeScanner';

// ── Receipt print (settings-aware, HTML-based) ────────────────
async function printReceipt(sale: {
  items: SaleItem[]; total: number; subtotal: number; discountAmount: number;
  taxAmount?: number;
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

  const itemsHtml = sale.items.map(i =>
    `<div class="row"><span>${i.name} ×${i.quantity}</span><span>${i.isGift ? 'FOC' : ((i.price - i.discountAmount) * i.quantity).toLocaleString() + ' MMK'}</span></div>`
  ).join('');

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
img.logo { max-width: 65%; max-height: 55px; object-fit: contain; display: block; margin: 0 auto 4px; }
</style></head><body>
${settings.shopLogo ? `<img class="logo" src="${settings.shopLogo}" />` : ''}
<div class="c b">${settings.shopName}</div>
${settings.shopAddress ? `<div class="c" style="font-size:0.9em">${settings.shopAddress}</div>` : ''}
${settings.shopPhone ? `<div class="c" style="font-size:0.9em">Ph: ${settings.shopPhone}</div>` : ''}
<div class="line"></div>
<div class="row"><span>ရက်စွဲ:</span><span>${new Date().toLocaleString('my-MM')}</span></div>
<div class="row"><span>ရောင်းသူ:</span><span>${sale.createdBy}</span></div>
${sale.customerName ? `<div class="row"><span>ဝယ်သူ:</span><span>${sale.customerName}</span></div>` : ''}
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
const ProductCard = React.memo(function ProductCard({ product, onAdd, onAddBatch }: { product: Product; onAdd: (p: Product) => void; onAddBatch?: (p: Product) => void }) {
  const outOfStock = !product.isService && product.stock === 0;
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
      {product.imageBase64 && (
        <div className="w-full h-16 rounded-lg overflow-hidden mb-2 -mx-0">
          <img src={product.imageBase64} className="w-full h-full object-cover" />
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
          outOfStock ? 'bg-gray-100 text-gray-400' : product.stock < 10 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-700'
        }`}>{outOfStock ? 'ပြတ်' : product.isService ? '∞' : product.stock}</div>
      </div>
      </button>
      {hasBatch && !outOfStock && (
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
function Modal({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full sm:max-w-md bg-[#FDFCF8] rounded-t-3xl sm:rounded-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
        {children}
      </div>
    </div>
  );
}

// ── KPay Info Modal ───────────────────────────────────────────
function KPayModal({ open, onClose, total, kpayPhone, kpayName, kpayQr }: {
  open: boolean; onClose: () => void; total: number;
  kpayPhone: string; kpayName: string; kpayQr: string;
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
              <Image src={kpayQr} alt="KPay QR" fill className="object-contain" />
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

  // Load KPay settings
  useEffect(() => {
    getSettings().then(s => {
      setKpayPhone(s.kpayPhone);
      setKpayName(s.kpayName);
      setKpayQr(s.kpayQrImage);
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

  const allProducts = useLiveQuery(() => db.products.toArray());
  const allCustomers = useLiveQuery(() => db.customers.toArray());

  // Permissions (same pattern as AppLayout): admin or 'apply_discount'
  const userRecord = useLiveQuery(
    () => session?.userId ? db.users.get(session.userId) : Promise.resolve(undefined),
    [session?.userId]
  );
  const canDiscount = session?.role === 'admin' || (userRecord?.permissions ?? []).includes('apply_discount');

  const filteredProducts = useMemo(() => {
    const products = allProducts || [];
    if (!debouncedSearch) return products;
    const s = debouncedSearch.toLowerCase();
    return products.filter(p => p.name.toLowerCase().includes(s) || p.barcode.includes(s) || (p.sku ?? '').toLowerCase().includes(s));
  }, [allProducts, debouncedSearch]);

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
  const updateCartPrice = (productId: string, newPrice: number) => {
    setCart(prev => {
      const item = prev.find(i => i.productId === productId);
      if (item && item.price !== newPrice && newPrice > 0) {
        // Log price change
        db.priceLogs.add({
          productId,
          productName: item.name,
          oldPrice: item.price,
          newPrice: Math.max(0, newPrice),
          changedBy: session?.username ?? 'unknown',
          createdAt: Date.now(),
        }).catch(() => {});
      }
      return prev.map(i => i.productId === productId ? { ...i, price: Math.max(0, newPrice), ...(i.isGift ? { discountAmount: Math.max(0, newPrice), discountValue: Math.max(0, newPrice), discountType: 'fixed' as const } : {}) } : i);
    });
  };

  const addServiceItem = () => {
    const name = svcName.trim();
    const price = parseFloat(svcPrice) || 0;
    if (!name) return;
    const id = 'svc_' + Date.now();
    setCart(prev => [...prev, { productId: id, name, price, quantity: 1, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0, isGift: false }]);
    setSvcName(''); setSvcPrice(''); setServiceModal(false);
  };

  const addToCart = useCallback((product: Product, asBatch = false) => {
    if (!product.isService && product.stock === 0) return;
    const batchSize = product.batchSize ?? 1;
    const usePrice = asBatch
      ? (product.batchPrice ?? product.price * batchSize)
      : product.price;
    const batchKey = asBatch ? `${product.id!}_batch` : product.id!;
    setCart(prev => {
      const ex = prev.find(i => i.productId === batchKey);
      if (ex) {
        const nextQty = ex.quantity + 1;
        const pcsNeeded = asBatch ? nextQty * batchSize : nextQty;
        if (!product.isService && pcsNeeded > product.stock) return prev;
        return prev.map(i => i.productId === batchKey ? { ...i, quantity: i.quantity + 1 } : i);
      }
      const pcsNeeded = asBatch ? batchSize : 1;
      if (!product.isService && pcsNeeded > product.stock) return prev;
      return [...prev, {
        productId: batchKey,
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
  }, []);

  const updateQuantity = useCallback((productId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.productId !== productId) return item;
      if (item.productId.startsWith('svc_')) return { ...item, quantity: Math.max(0, item.quantity + delta) };
      const realId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
      const stock = allProducts?.find(p => p.id === realId)?.stock ?? Infinity;
      const batchSize = item.isBatch ? (item.batchSize ?? 1) : 1;
      const maxQty = Math.floor(stock / batchSize);
      return { ...item, quantity: Math.min(maxQty, Math.max(0, item.quantity + delta)) };
    }).filter(i => i.quantity > 0));
  }, [allProducts]);

  const updateItemDiscount = useCallback((productId: string, type: 'fixed' | 'percent', value: number) => {
    if (!canDiscount) return;
    setCart(prev => prev.map(item => {
      if (item.productId !== productId) return item;
      if (item.isGift) return item;
      return { ...item, discountType: type, discountValue: value, discountAmount: type === 'percent' ? (item.price * value) / 100 : value };
    }));
  }, [canDiscount]);

  const toggleItemGift = (productId: string) => {
    if (!canDiscount) return;
    setCart(prev => prev.map(item => {
      if (item.productId !== productId) return item;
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
  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);

  // Normal checkout
  const handleCheckout = async () => {
    if (cart.length === 0 || isProcessing) return;
    setIsProcessing(true);
    try {
      await db.transaction('rw', db.products, db.sales, db.customers, async () => {
        for (const item of cart) {
          if (item.productId.startsWith('svc_')) continue;
          const realProductId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
          const p = await db.products.get(realProductId);
          const pcsNeeded = item.isBatch ? item.quantity * (item.batchSize ?? 1) : item.quantity;
          if (!p || p.stock < pcsNeeded) { alert(`"${item.name}" လက်ကျန် မလုံလောက်ပါ။`); throw new Error('STOCK_CHECK_FAILED'); }
        }
        await db.sales.add({
          items: cart, total, subtotal, taxAmount,
          discountAmount: txnDiscount, discountType, discountValue,
          customerId: selectedCustomer?.id,
          pointsEarned, pointsRedeemed: redeemPoints,
          paymentMethod,
          kpayPhone: paymentMethod === 'kpay' ? kpayPhone : undefined,
          createdAt: Date.now(), synced: 0,
          createdBy: session?.username ?? 'unknown',
        });
        for (const item of cart) {
          if (item.productId.startsWith('svc_')) continue;
          const realProductId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
          const p = await db.products.get(realProductId);
          if (p && !p.isService) {
            const pcsToDeduct = item.isBatch ? item.quantity * (item.batchSize ?? 1) : item.quantity;
            await db.products.update(realProductId, { stock: Math.max(0, p.stock - pcsToDeduct) });
          }
        }
        if (currentCustomer?.id) {
          await db.customers.update(currentCustomer.id, {
            points: Math.max(0, (currentCustomer.points || 0) - redeemPoints) + pointsEarned,
            totalSpent: (currentCustomer.totalSpent || 0) + total,
          });
        }
      });
      setCheckoutDone(true);
    } catch (e) {
      if (!(e instanceof Error && e.message === 'STOCK_CHECK_FAILED')) {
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
    setIsProcessing(true);
    try {
      await db.transaction('rw', db.products, db.credits, async () => {
        for (const item of cart) {
          if (item.productId.startsWith('svc_')) continue;
          const realProductId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
          const p = await db.products.get(realProductId);
          const pcsNeeded = item.isBatch ? item.quantity * (item.batchSize ?? 1) : item.quantity;
          if (!p || p.stock < pcsNeeded) { alert(`"${item.name}" လက်ကျန် မလုံလောက်ပါ။`); throw new Error('STOCK_CHECK_FAILED'); }
        }
        // total already includes taxAmount (shared total computation)
        await db.credits.add({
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
        for (const item of cart) {
          if (item.productId.startsWith('svc_')) continue;
          const realProductId = item.isBatch ? item.productId.replace('_batch', '') : item.productId;
          const p = await db.products.get(realProductId);
          if (p && !p.isService) {
            const pcsToDeduct = item.isBatch ? item.quantity * (item.batchSize ?? 1) : item.quantity;
            await db.products.update(realProductId, { stock: Math.max(0, p.stock - pcsToDeduct) });
          }
        }
      });
      setCheckoutDone(true);
    } catch (e) {
      if (!(e instanceof Error && e.message === 'STOCK_CHECK_FAILED')) {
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
          <div key={item.productId} className="space-y-2">
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1">
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--ink)' }}>{item.name}</div>
                  {item.isGift && <span className="text-[7px] font-black px-1.5 py-0.5 rounded shrink-0 bg-[#C5A880] text-[#2C2420]">FOC</span>}
                </div>
                {editingPrice === item.productId ? (
                <input type="number" autoFocus defaultValue={item.price}
                  className="w-24 text-[10px] font-mono font-black rounded-lg px-2 py-0.5 focus:outline-none"
                  style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--gold)' }}
                  onBlur={e => { updateCartPrice(item.productId, parseFloat(e.target.value)); setEditingPrice(null); }}
                  onKeyDown={e => { if (e.key === 'Enter') { updateCartPrice(item.productId, parseFloat((e.target as HTMLInputElement).value)); setEditingPrice(null); } }} />
              ) : (
                <button type="button" onClick={() => setEditingPrice(item.productId)}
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
              const prod = (allProducts || []).find(p => p.id === item.productId);
              if (prod && item.price > 0 && item.price < prod.cost) {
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
                <button onClick={() => updateQuantity(item.productId, -1)} className="p-1 hover:bg-white rounded-md"><Minus size={10} /></button>
                <span className="w-6 text-center font-mono text-xs font-black">{item.quantity}</span>
                <button onClick={() => updateQuantity(item.productId, 1)} className="p-1 hover:bg-white rounded-md"><Plus size={10} /></button>
              </div>
              <div className="flex items-center gap-1 bg-[#2C2420]/5 rounded-lg p-1 flex-1">
                <Tag size={9} className="opacity-30 shrink-0" />
                <input type="text" inputMode="numeric" pattern="[0-9]*" disabled={!canDiscount || item.isGift}
                  className="w-16 bg-transparent text-sm font-black focus:outline-none text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                  value={item.discountValue || ''} placeholder="0"
                  onChange={e => { const v = e.target.value.replace(/[^0-9.]/g,''); updateItemDiscount(item.productId, item.discountType, parseFloat(v) || 0); }}
                />
                <button disabled={!canDiscount} onClick={() => updateItemDiscount(item.productId, item.discountType === 'percent' ? 'fixed' : 'percent', item.discountValue)}
                  className="text-[8px] font-black bg-white px-1 py-0.5 rounded disabled:opacity-40">
                  {item.discountType === 'percent' ? '%' : 'Ks'}
                </button>
              </div>
              <button onClick={() => toggleItemGift(item.productId)} title="လက်ဆောင် (FOC)" disabled={!canDiscount}
                className={`p-1.5 rounded-lg disabled:opacity-40 ${item.isGift ? 'bg-[#C5A880] text-[#2C2420]' : 'text-[#8B6B4F] hover:bg-[#C5A880]/20'}`}>
                <Gift size={11} />
              </button>
              <button onClick={() => updateQuantity(item.productId, -item.quantity)} className="p-1.5 text-red-400 hover:bg-red-50 rounded-lg">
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
          <button onClick={() => setServiceModal(true)}
            className="px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest shrink-0"
            style={{ background: 'var(--gold-dim)', color: 'var(--gold)' }}
            title="Service ထည့်မည်">
            + Svc
          </button>
          {/* Camera scan button */}
          <button onClick={() => setIsScannerOpen(true)} title="Barcode Scan"
            className="flex items-center justify-center px-3 py-3 rounded-xl border border-[#2C2420]/10 bg-white text-[#2C2420]/50 hover:text-[#8B6B4F] hover:border-[#8B6B4F]/40 transition-colors shadow-sm shrink-0">
            <Camera size={18} />
          </button>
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
              <ProductCard key={p.id} product={p} onAdd={addToCart} onAddBatch={(p) => addToCart(p, true)} />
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
                {!isCreditMode && (
                  <button onClick={() => {
                    printReceipt({ items: cart, total, subtotal, taxAmount, discountAmount: txnDiscount + pointsDiscount, pointsEarned, pointsRedeemed: redeemPoints, paymentMethod, kpayPhone, customerName: currentCustomer?.name, createdBy: session?.username ?? 'unknown' });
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

      {/* KPay QR Modal */}
      <KPayModal
        open={isKPayModalOpen}
        onClose={() => setIsKPayModalOpen(false)}
        total={total}
        kpayPhone={kpayPhone}
        kpayName={kpayName}
        kpayQr={kpayQr}
      />

      {/* Service Item Modal */}
      {serviceModal && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setServiceModal(false)} />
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
              <div className="flex gap-3 pt-1">
                <button onClick={() => setServiceModal(false)}
                  className="flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-xs border"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>မလုပ်ပါ</button>
                <button onClick={addServiceItem}
                  className="flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-xs"
                  style={{ background: 'var(--gold)', color: 'var(--ink)' }}>Cart ထည့်မည်</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}