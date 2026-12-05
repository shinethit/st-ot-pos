'use client';

import React, { useState, useRef } from 'react';
import { db, type Product, type VoucherItem, type InventoryVoucher } from '@/lib/db';
import { roundQty } from '@/lib/stock';
import { DEFAULT_MODULES } from '@/lib/modules';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search, Trash2, X, CheckCircle2, Camera, ImagePlus, Eye } from 'lucide-react';
import { format } from 'date-fns';

const getNow = () => Date.now();

// ── Photo Capture Component ──────────────────────────────────
function PhotoCapture({
  value, onChange
}: {
  value?: string;
  onChange: (base64: string | undefined) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [showCam, setShowCam] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);

  const openCamera = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      setStream(s);
      setShowCam(true);
      setTimeout(() => { if (videoRef.current) videoRef.current.srcObject = s; }, 100);
    } catch {
      alert('Camera မရနိုင်ပါ — ဓါတ်ပုံဖိုင် upload ပါ');
    }
  };

  const capture = async () => {
    if (!videoRef.current || !canvasRef.current) return;
    const v = videoRef.current;
    const c = canvasRef.current;
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')?.drawImage(v, 0, 0);
    const raw = c.toDataURL('image/jpeg', 0.8);
    stopCam();
    try { const m = await import('@/lib/cloudinary'); onChange(await m.downscaleDataUrl(raw, 1200, 0.8)); } catch { onChange(raw); }
  };

  const stopCam = () => {
    stream?.getTracks().forEach(t => t.stop());
    setStream(null);
    setShowCam(false);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      const raw = ev.target?.result as string;
      try { const m = await import('@/lib/cloudinary'); onChange(await m.downscaleDataUrl(raw, 1200, 0.8)); } catch { onChange(raw); }
    };
    reader.readAsDataURL(file);
  };

  if (showCam) return (
    <div className="relative rounded-2xl overflow-hidden" style={{ border: '1px solid var(--line)' }}>
      <video ref={videoRef} autoPlay playsInline className="w-full rounded-2xl" style={{ maxHeight: 240 }} />
      <canvas ref={canvasRef} className="hidden" />
      <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-3">
        <button type="button" onClick={stopCam}
          className="px-4 py-2 rounded-xl font-black text-xs" style={{ background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
          မလုပ်တော့
        </button>
        <button type="button" onClick={capture}
          className="px-5 py-2 rounded-xl font-black text-xs flex items-center gap-2"
          style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
          <Camera size={14} /> ရိုက်မည်
        </button>
      </div>
    </div>
  );

  if (value) return (
    <div className="relative rounded-2xl overflow-hidden group" style={{ border: '1px solid var(--line)' }}>
      <img src={value} alt="voucher" className="w-full object-cover" style={{ maxHeight: 180 }} />
      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center gap-3 opacity-0 group-hover:opacity-100">
        <button type="button" onClick={() => onChange(undefined)}
          className="p-2 rounded-xl bg-red-500 text-white"><Trash2 size={14} /></button>
      </div>
    </div>
  );

  return (
    <div className="flex gap-2">
      <button type="button" onClick={openCamera}
        className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-black text-xs border transition-colors"
        style={{ borderColor: 'var(--line)', color: 'var(--ink2)' }}
        onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--gold)'}
        onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--line)'}>
        <Camera size={15} /> Camera
      </button>
      <button type="button" onClick={() => fileRef.current?.click()}
        className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-black text-xs border transition-colors"
        style={{ borderColor: 'var(--line)', color: 'var(--ink2)' }}
        onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--gold)'}
        onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--line)'}>
        <ImagePlus size={15} /> ဓါတ်ပုံရွေး
      </button>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

// ── Photo Preview Modal ──────────────────────────────────────
function PhotoModal({ src, onClose }: { src: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />
      <div className="relative max-w-2xl w-full">
        <img src={src} alt="voucher photo" className="w-full rounded-2xl shadow-2xl" />
        <button onClick={onClose}
          className="absolute top-3 right-3 p-2 rounded-full bg-black/50 text-white hover:bg-black/70">
          <X size={18} />
        </button>
      </div>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────
export default function VouchersPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [voucherItems, setVoucherItems] = useState<VoucherItem[]>([]);
  const [search, setSearch] = useState('');
  const [supplier, setSupplier] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierNote, setSupplierNote] = useState('');
  const [voucherNo, setVoucherNo] = useState('');
  const [photoBase64, setPhotoBase64] = useState<string | undefined>();
  const [showSupplierList, setShowSupplierList] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const vouchers = useLiveQuery(() => db.vouchers.orderBy('createdAt').reverse().toArray());
  const allProducts = useLiveQuery(() => db.products.toArray());
  const settings = useLiveQuery(() => db.settings.toCollection().first());
  const modules = settings?.modules ?? DEFAULT_MODULES;
  const [levelSel, setLevelSel] = useState<Record<string, number>>({});

  const knownSuppliers = React.useMemo(() => {
    const seen = new Map<string, { name: string; phone?: string }>();
    (vouchers || []).forEach(v => {
      if (v.supplier && !seen.has(v.supplier)) {
        seen.set(v.supplier, { name: v.supplier, phone: v.supplierPhone });
      }
    });
    return Array.from(seen.values());
  }, [vouchers]);

  const filteredProducts = React.useMemo(() => {
    const products = allProducts || [];
    if (!search) return products;
    const s = search.toLowerCase();
    return products.filter(p => p.name.toLowerCase().includes(s) || p.barcode.includes(s));
  }, [allProducts, search]);

  const addItemToVoucher = (product: Product) => {
    setVoucherItems(prev => {
      if (prev.find(i => i.productId === product.id)) return prev;
      return [...prev, { productId: product.id!, name: product.name, quantity: 1, purchasePrice: product.cost, unit: product.unit }];
    });
  };

  const updateItem = (productId: string, field: keyof VoucherItem, value: unknown) => {
    setVoucherItems(prev => prev.map(i => i.productId === productId ? { ...i, [field]: value } : i));
  };

  const removeItem = (productId: string) => {
    setVoucherItems(prev => prev.filter(i => i.productId !== productId));
  };

  const totalCost = voucherItems.reduce((s, i) => s + i.purchasePrice * i.quantity, 0);

  const handleDeleteVoucher = async (voucher: NonNullable<typeof vouchers>[number]) => {
    if (!confirm(`ဘောင်ချာ "${voucher.voucherNo}" ကို ဖျက်မည်လား?\nStock ကို ပြန်နုတ်မည်ဖြစ်သည်။`)) return;
    for (const item of voucher.items) {
      const p = await db.products.get(item.productId);
      if (p) { await db.products.update(item.productId, { stock: Math.max(0, roundQty(p.stock - item.quantity)) }); try { const m = await import('@/lib/sync'); await m.recordStockDelta(item.productId, -item.quantity, p.stock); } catch { /* absolute-value outbox entry already queued */ } }
    }
    await db.vouchers.delete(voucher.id!);
  };

  const openModal = () => {
    setVoucherNo(`VR-${format(new Date(), 'yyyyMMddHHmmss')}`);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setVoucherItems([]);
    setSupplier(''); setSupplierPhone(''); setSupplierAddress(''); setSupplierNote('');
    setPhotoBase64(undefined);
  };

  const handleSubmit = async () => {
    if (voucherItems.length === 0) return;
    const now = getNow();
    const voucherId = await db.vouchers.add({
      voucherNo: voucherNo || `VR-${now.toString().slice(-6)}`,
      items: voucherItems, totalCost,
      supplier, supplierPhone, supplierAddress, supplierNote,
      photoBase64,
      photoPending: !!photoBase64,
      createdAt: now, synced: 0,
    } as Parameters<typeof db.vouchers.add>[0]);
    for (const item of voucherItems) {
      const p = await db.products.get(item.productId);
      if (p) {
        await db.products.update(item.productId, {
          stock: roundQty(p.stock + item.quantity),
          cost: item.purchasePrice,
          lastPurchasePrice: item.purchasePrice,
          updatedAt: now,
        });
        try { const m = await import('@/lib/sync'); await m.recordStockDelta(item.productId, item.quantity, p.stock); } catch { /* absolute-value outbox entry already queued */ }
      }
    }
    if (photoBase64) {
      try { const m = await import('@/lib/cloudinary'); const row = await db.vouchers.get(voucherId); if (row?.uid) await m.schedulePhotoUpload('vouchers', row.uid, photoBase64); } catch { /* pending marker stays; the migration job retries */ }
    }
    closeModal();
    alert('ဘောက်ချာ သိမ်းဆည်းပြီးပါပြီ။');
  };

  const acList = knownSuppliers.filter(s =>
    supplier ? s.name.toLowerCase().includes(supplier.toLowerCase()) : true
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex justify-between items-end">
        <div>
          <h1 className="font-display italic text-4xl mb-2" style={{ color: 'var(--ink)' }}>Vouchers</h1>
          <p className="text-sm font-bold uppercase tracking-widest" style={{ color: 'var(--gold)', opacity: 0.7 }}>
            ပစ္စည်းအဝင်များနှင့် ဝယ်ယူမှုကုန်ကျစရိတ်များ မှတ်တမ်းတင်ရန်
          </p>
        </div>
        <button onClick={openModal}
          className="flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg"
          style={{ background: 'var(--ink)', color: 'var(--gold-pale)' }}>
          <Plus size={16} /> ဘောက်ချာအသစ်
        </button>
      </div>

      {/* Voucher List */}
      <div className="rounded-3xl border overflow-hidden shadow-sm" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
        <div className="grid grid-cols-[1fr_1fr_80px_130px_160px] gap-4 p-5 border-b"
          style={{ borderColor: 'var(--line)', background: 'var(--card2)' }}>
          <div className="col-header">ဘောက်ချာနံပါတ်</div>
          <div className="col-header">ပေးသွင်းသူ</div>
          <div className="col-header">ပစ္စည်း</div>
          <div className="col-header">ရက်စွဲ</div>
          <div className="col-header text-right">ကုန်ကျငွေ</div>
        </div>
        <div>
          {vouchers?.map(voucher => (
            <div key={voucher.id}
              className="grid grid-cols-[1fr_1fr_80px_130px_160px] gap-4 p-5 items-center border-b group"
              style={{ borderColor: 'var(--line)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--card2)')}
              onMouseLeave={e => (e.currentTarget.style.background = '')}>
              <div className="font-mono font-black text-sm" style={{ color: 'var(--ink)' }}>{voucher.voucherNo}</div>
              <div>
                <div className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                  {voucher.supplier || <span style={{ opacity: 0.3 }}>မရှိပါ</span>}
                </div>
                {voucher.supplierPhone && (
                  <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{voucher.supplierPhone}</div>
                )}
              </div>
              <div className="text-sm font-bold" style={{ color: 'var(--ink2)' }}>{voucher.items.length} မျိုး</div>
              <div className="text-xs font-bold uppercase" style={{ color: 'var(--ink-light)' }}>
                {format(voucher.createdAt, 'MMM d, yyyy')}
              </div>
              <div className="flex items-center justify-end gap-2">
                {/* Photo preview button */}
                {(voucher.photoUrl || (voucher as InventoryVoucher).photoBase64) && (
                  <button
                    onClick={() => setPreviewPhoto(voucher.photoUrl || (voucher as InventoryVoucher).photoBase64!)}
                    className="p-1.5 rounded-lg opacity-60 hover:opacity-100 transition-all"
                    style={{ color: 'var(--gold)' }} title="ဓါတ်ပုံကြည့်မည်">
                    <Eye size={14} />
                  </button>
                )}
                <div className="data-value font-black text-sm" style={{ color: 'var(--gold)' }}>
                  {voucher.totalCost.toLocaleString()} Ks
                </div>
                {/* Delete — group hover */}
                <button
                  onClick={() => handleDeleteVoucher(voucher)}
                  className="p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-all text-red-400 hover:bg-red-50"
                  title="ဖျက်မည်">
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
          {(vouchers?.length ?? 0) === 0 && (
            <div className="py-20 text-center font-display italic text-2xl" style={{ opacity: 0.2 }}>
              ဘောက်ချာမှတ်တမ်း မရှိသေးပါ
            </div>
          )}
        </div>
      </div>

      {/* Photo Preview Modal */}
      {previewPhoto && <PhotoModal src={previewPhoto} onClose={() => setPreviewPhoto(null)} />}

      {/* Create Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={closeModal} />
          <div className="relative w-full max-w-5xl h-[95dvh] sm:h-[90vh] rounded-3xl flex flex-col overflow-hidden shadow-2xl border"
            style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}>

            {/* Modal Header */}
            <div className="p-6 border-b flex justify-between items-center shrink-0"
              style={{ borderColor: 'var(--line)', background: 'var(--card)' }}>
              <h2 className="font-display italic text-2xl" style={{ color: 'var(--ink)' }}>
                ပစ္စည်းအဝင် ဘောက်ချာအသစ်
              </h2>
              <button onClick={closeModal} className="p-2 rounded-full hover:opacity-70" style={{ color: 'var(--ink)' }}>
                <X size={22} />
              </button>
            </div>

            <div className="flex-1 flex flex-col sm:flex-row overflow-hidden">
              {/* Left — product search */}
              <div className="sm:w-64 border-b sm:border-b-0 sm:border-r flex flex-col p-4 gap-3 shrink-0"
                style={{ borderColor: 'var(--line)', background: 'var(--card)' }}>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2" size={14} style={{ color: 'var(--ink-light)' }} />
                  <input type="text" placeholder="ရှာဖွေရန်..." value={search} onChange={e => setSearch(e.target.value)}
                    className="w-full rounded-xl py-2.5 pl-9 pr-3 text-sm focus:outline-none"
                    style={{ background: 'var(--card2)', color: 'var(--ink)' }} />
                </div>
                <div className="flex-1 overflow-y-auto space-y-1">
                  {filteredProducts.map(product => (
                    <button key={product.id} onClick={() => addItemToVoucher(product)}
                      className="w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between group"
                      style={{ borderColor: 'var(--line)' }}
                      onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--gold-border)')}
                      onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--line)')}>
                      <div>
                        <div className="font-bold text-sm" style={{ color: 'var(--ink)' }}>{product.name}</div>
                        <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{product.barcode}</div>
                      </div>
                      <Plus size={13} className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--gold)' }} />
                    </button>
                  ))}
                </div>
              </div>

              {/* Right — form */}
              <div className="flex-1 flex flex-col p-5 gap-4 overflow-y-auto">
                {/* Supplier fields */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[9px] uppercase font-black tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.7 }}>ဘောက်ချာနံပါတ်</label>
                    <input value={voucherNo} onChange={e => setVoucherNo(e.target.value)} placeholder="VR-..."
                      className="w-full rounded-xl p-3 font-mono text-sm focus:outline-none"
                      style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                  </div>
                  <div className="relative">
                    <label className="text-[9px] uppercase font-black tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.7 }}>ပေးသွင်းသူ</label>
                    <input value={supplier}
                      onChange={e => { setSupplier(e.target.value); setShowSupplierList(true); }}
                      onFocus={() => setShowSupplierList(true)}
                      onBlur={() => setTimeout(() => setShowSupplierList(false), 150)}
                      placeholder="ပေးသွင်းသူ..."
                      className="w-full rounded-xl p-3 text-sm focus:outline-none"
                      style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                    {showSupplierList && acList.length > 0 && (
                      <div className="absolute top-full left-0 right-0 z-20 mt-1 rounded-xl shadow-xl border overflow-hidden"
                        style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
                        {acList.slice(0, 5).map(s => (
                          <button key={s.name} type="button"
                            onMouseDown={() => { setSupplier(s.name); setSupplierPhone(s.phone || ''); setShowSupplierList(false); }}
                            className="w-full text-left px-4 py-2.5 border-b last:border-0 hover:opacity-80"
                            style={{ borderColor: 'var(--line)' }}>
                            <div className="font-bold text-sm" style={{ color: 'var(--ink)' }}>{s.name}</div>
                            {s.phone && <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{s.phone}</div>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="text-[9px] uppercase font-black tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.7 }}>ဖုန်းနံပါတ်</label>
                    <input type="tel" value={supplierPhone} onChange={e => setSupplierPhone(e.target.value)} placeholder="09..."
                      className="w-full rounded-xl p-3 font-mono text-sm focus:outline-none"
                      style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                  </div>
                  <div>
                    <label className="text-[9px] uppercase font-black tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.7 }}>လိပ်စာ</label>
                    <input value={supplierAddress} onChange={e => setSupplierAddress(e.target.value)} placeholder="ဆိုင်လိပ်စာ..."
                      className="w-full rounded-xl p-3 text-sm focus:outline-none"
                      style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                  </div>
                </div>

                <div>
                  <label className="text-[9px] uppercase font-black tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.7 }}>မှတ်ချက်</label>
                  <input value={supplierNote} onChange={e => setSupplierNote(e.target.value)} placeholder="မှတ်ချက်..."
                    className="w-full rounded-xl p-3 text-sm focus:outline-none"
                    style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }} />
                </div>

                {/* Photo capture */}
                <div>
                  <label className="text-[9px] uppercase font-black tracking-widest mb-2 block" style={{ color: 'var(--gold)', opacity: 0.7 }}>
                    ဘောက်ချာဓါတ်ပုံ (ရွေးချယ်နိုင်)
                  </label>
                  <PhotoCapture value={photoBase64} onChange={setPhotoBase64} />
                </div>

                {/* Items table */}
                <div className="rounded-2xl border overflow-hidden" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
                  <div className="grid grid-cols-[1fr_80px_70px_110px_90px_40px] gap-3 px-4 py-3 border-b"
                    style={{ borderColor: 'var(--line)', background: 'var(--card2)' }}>
                    <div className="col-header">ပစ္စည်း</div>
                    <div className="col-header">အရေ</div>
                    <div className="col-header">ယူနစ်</div>
                    <div className="col-header">ရင်းစျေး</div>
                    <div className="col-header text-right">စုစုပေါင်း</div>
                    <div />
                  </div>
                  {voucherItems.map(item => {
                    const prod = (allProducts || []).find(p => p.id === item.productId);
                    const levels = modules.units ? (prod?.unitLevels ?? []) : [];
                    const selFactor = levelSel[item.productId] ?? 1;
                    const factor = levels.some(l => l.factor === selFactor) ? selFactor : 1;
                    const enteredQty = factor > 1 ? roundQty(item.quantity / factor) : item.quantity;
                    return (
                    <div key={item.productId}
                      className="grid grid-cols-[1fr_80px_70px_110px_90px_40px] gap-3 px-4 py-3 items-center border-b"
                      style={{ borderColor: 'var(--line)' }}>
                      <div className="font-bold text-sm" style={{ color: 'var(--ink)' }}>{item.name}</div>
                      <input type="number" step={modules.units ? '0.001' : '1'} value={enteredQty}
                        onChange={e => {
                          const entered = modules.units ? roundQty(parseFloat(e.target.value)) || 0 : parseInt(e.target.value) || 0;
                          updateItem(item.productId, 'quantity', roundQty(entered * factor));
                          if (factor > 1) updateItem(item.productId, 'unit', prod?.unitLevels?.find(l => l.factor === factor)?.name ?? item.unit);
                        }}
                        className="w-full rounded-lg p-2 text-sm font-mono font-black focus:outline-none"
                        style={{ background: 'var(--card2)', color: 'var(--ink)' }} />
                      {modules.units && levels.length > 1 ? (
                        <select value={String(factor)} onChange={e => {
                          const f = parseInt(e.target.value, 10) || 1;
                          setLevelSel(prev => ({ ...prev, [item.productId]: f }));
                          const lv = levels.find(l => l.factor === f);
                          updateItem(item.productId, 'unit', lv && f > 1 ? lv.name : prod?.unit ?? item.unit);
                        }}
                          className="w-full rounded-lg p-2 text-xs font-bold focus:outline-none"
                          style={{ background: 'var(--card2)', color: 'var(--ink)' }}>
                          {levels.map(lv => (
                            <option key={lv.factor} value={String(lv.factor)}>{lv.name}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-bold" style={{ color: 'var(--ink-light)' }}>{item.unit}</span>
                      )}
                      <input type="number" value={item.purchasePrice}
                        onChange={e => updateItem(item.productId, 'purchasePrice', parseFloat(e.target.value) || 0)}
                        className="w-full rounded-lg p-2 text-sm font-mono font-black focus:outline-none"
                        style={{ background: 'var(--card2)', color: 'var(--ink)' }} />
                      <div className="text-right font-mono font-black text-sm" style={{ color: 'var(--gold)' }}>
                        {(item.purchasePrice * item.quantity).toLocaleString()}
                      </div>
                      <button onClick={() => removeItem(item.productId)}
                        className="p-1.5 rounded-lg text-red-400 hover:bg-red-50">
                        <Trash2 size={13} />
                      </button>
                    </div>
                    );
                  })}
                  {voucherItems.length === 0 && (
                    <div className="py-10 text-center font-display italic" style={{ opacity: 0.2 }}>
                      ဘယ်ဘက်မှ ပစ္စည်းများကို ရွေးချယ်ပါ
                    </div>
                  )}
                </div>

                {/* Save bar */}
                <div className="flex items-center justify-between px-6 py-5 rounded-2xl shrink-0"
                  style={{ background: 'var(--ink)' }}>
                  <div>
                    <div className="text-[9px] uppercase font-black tracking-widest mb-1" style={{ color: 'rgba(197,162,74,0.5)' }}>
                      စုစုပေါင်း ကုန်ကျငွေ
                    </div>
                    <div className="text-3xl font-display italic" style={{ color: 'var(--gold-light)' }}>
                      {totalCost.toLocaleString()} Ks
                    </div>
                  </div>
                  <button onClick={handleSubmit} disabled={voucherItems.length === 0}
                    className="flex items-center gap-2 px-8 py-4 rounded-xl font-black uppercase tracking-widest text-sm transition-all active:scale-95 disabled:opacity-30"
                    style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
                    <CheckCircle2 size={18} /> ဘောက်ချာသိမ်းမည်
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}