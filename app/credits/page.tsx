'use client';

import React, { useState, useMemo } from 'react';
import { db, type Credit } from '@/lib/db';
import { printCreditReprint } from '@/lib/print';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import { X, CheckCircle, Clock, AlertCircle, ChevronDown, ChevronUp, ShoppingBag, Truck, Plus, Printer } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';

function StatusBadge({ status, remaining }: { status: Credit['status']; remaining: number }) {
  if (status === 'paid') return <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest bg-emerald-50 text-emerald-700 px-2 py-1 rounded-full"><CheckCircle size={10} /> ပြည့်ဆပ်ပြီ</span>;
  if (status === 'partial') return <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest bg-amber-50 text-amber-700 px-2 py-1 rounded-full"><Clock size={10} /> {remaining.toLocaleString()} ကျန်</span>;
  return <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest bg-red-50 text-red-600 px-2 py-1 rounded-full"><AlertCircle size={10} /> {remaining.toLocaleString()} MMK</span>;
}

function AddPurchaseModal({ open, onClose, session }: { open: boolean; onClose: () => void; session: { username: string } | null }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const vouchers = useLiveQuery(() => db.vouchers.orderBy('createdAt').reverse().limit(50).toArray());
  const known = useMemo(() => {
    const m = new Map<string, string>();
    (vouchers || []).forEach(v => { if (v.supplier && !m.has(v.supplier)) m.set(v.supplier, (v as typeof v & { supplierPhone?: string }).supplierPhone || ''); });
    return Array.from(m.entries()).map(([n, p]) => ({ name: n, phone: p }));
  }, [vouchers]);
  const [showAC, setShowAC] = useState(false);

  const save = async () => {
    if (!name.trim() || !amount || parseFloat(amount) <= 0) return alert('ပေးသွင်းသူ နှင့် ပမာဏ ဖြည့်ပါ');
    await db.credits.add({
      customerName: name.trim(), customerPhone: phone.trim(),
      creditType: 'purchase', supplierName: name.trim(),
      items: desc ? [{ productId: 'manual', name: desc, price: parseFloat(amount), quantity: 1, discountAmount: 0, discountType: 'fixed' as const, discountValue: 0 }] : [],
      total: parseFloat(amount), paidAmount: 0, status: 'open',
      dueDate: due ? new Date(due).getTime() : undefined,
      createdAt: Date.now(), createdBy: session?.username ?? 'unknown', synced: 0,
    });
    setName(''); setPhone(''); setDesc(''); setAmount(''); setDue('');
    onClose();
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4 border" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
        <div className="flex justify-between items-center">
          <h2 className="font-display italic text-xl" style={{ color: 'var(--ink)' }}>အဝယ်အကြွေး ထည့်မည်</h2>
          <button onClick={onClose} className="p-1.5 rounded-full hover:opacity-70"><X size={20} style={{ color: 'var(--ink)' }} /></button>
        </div>
        <div className="relative">
          <label className="text-[9px] font-black uppercase tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ပေးသွင်းသူ *</label>
          <input value={name} onChange={e => { setName(e.target.value); setShowAC(true); }} onFocus={() => setShowAC(true)} onBlur={() => setTimeout(() => setShowAC(false), 150)}
            placeholder="ပေးသွင်းသူ..." className="w-full rounded-xl p-3 text-sm focus:outline-none" style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }} />
          {showAC && known.filter(s => s.name.toLowerCase().includes(name.toLowerCase())).length > 0 && (
            <div className="absolute top-full left-0 right-0 z-10 mt-1 rounded-xl shadow-xl border overflow-hidden" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
              {known.filter(s => s.name.toLowerCase().includes(name.toLowerCase())).slice(0, 5).map(s => (
                <button key={s.name} type="button" onMouseDown={() => { setName(s.name); setPhone(s.phone); setShowAC(false); }}
                  className="w-full text-left px-4 py-2.5 border-b last:border-0 hover:opacity-80" style={{ borderColor: 'var(--line)' }}>
                  <div className="font-bold text-sm" style={{ color: 'var(--ink)' }}>{s.name}</div>
                  {s.phone && <div className="text-[10px] font-mono" style={{ color: 'var(--ink-light)' }}>{s.phone}</div>}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[9px] font-black uppercase tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ဖုန်း</label>
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="09..." type="tel"
              className="w-full rounded-xl p-3 text-sm font-mono focus:outline-none" style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }} />
          </div>
          <div>
            <label className="text-[9px] font-black uppercase tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ပမာဏ (Ks) *</label>
            <input type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0"
              className="w-full rounded-xl p-3 font-mono font-black text-lg focus:outline-none" style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }} />
          </div>
        </div>
        <div>
          <label className="text-[9px] font-black uppercase tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ဝယ်ယူမှု အကြောင်းအရာ</label>
          <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="ဥပမာ — ဆပ်ပြာ ၁၀ ကြိမ်..."
            className="w-full rounded-xl p-3 text-sm focus:outline-none" style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }} />
        </div>
        <div>
          <label className="text-[9px] font-black uppercase tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ပေးရမည့်ရက် (ရွေးချယ်နိုင်)</label>
          <input type="date" value={due} onChange={e => setDue(e.target.value)}
            className="w-full rounded-xl p-3 text-sm focus:outline-none" style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }} />
        </div>
        <div className="flex gap-3 pt-1">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-xs border" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>မလုပ်ပါ</button>
          <button onClick={save} className="flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-xs" style={{ background: 'var(--gold)', color: 'var(--ink)' }}>ထည့်မည်</button>
        </div>
      </div>
    </div>
  );
}

export default function CreditsPage() {
  const { session } = useAuth();
  const [tab, setTab] = useState<'sale' | 'purchase'>('sale');
  const [filterStatus, setFilterStatus] = useState<'all' | 'open' | 'partial' | 'paid'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [payModal, setPayModal] = useState<Credit | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const allCredits = useLiveQuery(() => db.credits.orderBy('createdAt').reverse().toArray());
  const allPayments = useLiveQuery(() => db.creditPayments.toArray());

  const saleCredits = useMemo(() => (allCredits || []).filter(c => (c.creditType ?? 'sale') === 'sale'), [allCredits]);
  const purchaseCredits = useMemo(() => (allCredits || []).filter(c => c.creditType === 'purchase'), [allCredits]);
  const activeList = tab === 'sale' ? saleCredits : purchaseCredits;
  const credits = useMemo(() => filterStatus === 'all' ? activeList : activeList.filter(c => c.status === filterStatus), [activeList, filterStatus]);
  const getPayments = (id: string) => (allPayments || []).filter(p => p.creditId === id).sort((a, b) => a.createdAt - b.createdAt);
  const stats = useMemo(() => ({
    totalDebt: activeList.filter(c => c.status !== 'paid').reduce((s, c) => s + (c.total - c.paidAmount), 0),
    openCount: activeList.filter(c => c.status === 'open').length,
    partialCount: activeList.filter(c => c.status === 'partial').length,
    paidCount: activeList.filter(c => c.status === 'paid').length,
  }), [activeList]);

  const handlePayment = async () => {
    if (!payModal?.id) return;
    const amt = Math.min(parseFloat(payAmount) || 0, payModal.total - payModal.paidAmount);
    if (amt <= 0) return;
    const newPaid = payModal.paidAmount + amt;
    const newStatus: Credit['status'] = newPaid >= payModal.total ? 'paid' : 'partial';
    await db.credits.update(payModal.id, { paidAmount: newPaid, status: newStatus });
    await db.creditPayments.add({ creditId: payModal.id, amount: amt, note: payNote || undefined, createdAt: Date.now(), createdBy: session?.username ?? 'unknown' });
    setPayModal(null); setPayAmount(''); setPayNote('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="font-display italic text-4xl mb-1" style={{ color: 'var(--ink)' }}>Credits</h1>
          <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: 'var(--gold)', opacity: 0.6 }}>Credit Management</p>
        </div>
        {tab === 'purchase' && (
          <button onClick={() => setAddOpen(true)} className="flex items-center gap-2 px-4 py-3 rounded-xl font-black uppercase tracking-widest text-xs" style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
            <Plus size={14} /> အဝယ်အကြွေး
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-2xl w-fit" style={{ background: 'var(--card2)' }}>
        {([['sale', 'အကြွေးရောင်း', ShoppingBag], ['purchase', 'အဝယ်အကြွေး', Truck]] as const).map(([id, label, Icon]) => (
          <button key={id} onClick={() => { setTab(id); setFilterStatus('all'); }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] transition-colors"
            style={tab === id ? { background: id === 'purchase' ? 'var(--gold)' : 'var(--ink)', color: id === 'purchase' ? 'var(--ink)' : 'var(--bg)' } : { opacity: 0.45 }}>
            <Icon size={12} />{label}
          </button>
        ))}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: tab === 'sale' ? 'ကြွေးကျန်' : 'ပေးရကျန်', value: stats.totalDebt.toLocaleString(), unit: 'MMK', color: 'text-red-500' },
          { label: 'မပေးရသေး', value: stats.openCount, unit: 'ဦး', color: '' },
          { label: 'တစ်ဝက်', value: stats.partialCount, unit: 'ဦး', color: 'text-amber-500' },
          { label: 'ပြည့်ဆပ်ပြီ', value: stats.paidCount, unit: 'ဦး', color: 'text-emerald-500' },
        ].map(s => (
          <div key={s.label} className="p-4 rounded-2xl border shadow-sm" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <div className={`text-[9px] font-black uppercase tracking-widest mb-2 ${s.color}`} style={!s.color ? { color: 'var(--ink-light)' } : {}}>{s.label}</div>
            <div className={`font-mono font-black text-xl ${s.color}`} style={!s.color ? { color: 'var(--ink)' } : {}}>{s.value}</div>
            <div className="text-[9px] font-bold mt-0.5" style={{ color: 'var(--ink-light)' }}>{s.unit}</div>
          </div>
        ))}
      </div>

      {/* Filter */}
      <div className="flex gap-2 flex-wrap">
        {(['all', 'open', 'partial', 'paid'] as const).map(f => (
          <button key={f} onClick={() => setFilterStatus(f)}
            className="px-4 py-2 rounded-xl font-black uppercase tracking-widest text-[10px] transition-colors"
            style={filterStatus === f ? { background: 'var(--ink)', color: 'var(--bg)' } : { background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink2)' }}>
            {f === 'all' ? 'အားလုံး' : f === 'open' ? 'မပေးရသေး' : f === 'partial' ? 'တစ်ဝက်' : 'ပြည့်ဆပ်ပြီ'}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="space-y-3">
        {credits.length === 0 && <div className="py-20 text-center font-display italic text-xl" style={{ opacity: 0.2 }}>{tab === 'sale' ? 'အကြွေးရောင်း' : 'အဝယ်အကြွေး'} မရှိသေးပါ</div>}
        {credits.map(credit => {
          const remaining = credit.total - credit.paidAmount;
          const payments = getPayments(credit.id!);
          const isExpanded = expandedId === credit.id;
          const isPurchase = credit.creditType === 'purchase';
          return (
            <div key={credit.id} className={`rounded-2xl border shadow-sm overflow-hidden ${credit.status === 'paid' ? 'border-emerald-100' : credit.status === 'partial' ? 'border-amber-100' : 'border-red-100'}`} style={{ background: 'var(--card)' }}>
              <div className="p-4 flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${isPurchase ? 'bg-purple-100 text-purple-700' : credit.status === 'paid' ? 'bg-emerald-100 text-emerald-700' : credit.status === 'partial' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                  {isPurchase ? <Truck size={16} /> : credit.customerName[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-0.5">
                    <span className="font-bold text-sm" style={{ color: 'var(--ink)' }}>{credit.customerName}</span>
                    <StatusBadge status={credit.status} remaining={remaining} />
                    {credit.dueDate && credit.status !== 'paid' && (
                      <span className={`text-[8px] font-black px-1.5 py-0.5 rounded-full ${credit.dueDate < Date.now() ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                        {credit.dueDate < Date.now() ? '⚠' : '📅'} {format(credit.dueDate, 'dd/MM')}
                      </span>
                    )}
                  </div>
                  <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{credit.customerPhone} · {format(credit.createdAt, 'dd/MM/yyyy')} · {credit.createdBy}</div>
                </div>
                <div className="text-right shrink-0 mr-1">
                  <div className="font-mono font-black text-base" style={{ color: 'var(--ink)' }}>{credit.total.toLocaleString()}</div>
                  {credit.paidAmount > 0 && <div className="text-[9px] font-mono text-emerald-600">+{credit.paidAmount.toLocaleString()} ပေးပြီ</div>}
                </div>
                <div className="flex gap-1 shrink-0">
                  {credit.status !== 'paid' && (
                    <button onClick={() => { setPayModal(credit); setPayAmount(String(remaining)); }}
                      className="px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest"
                      style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
                      {isPurchase ? 'ငွေပေး' : 'ရမည်'}
                    </button>
                  )}
                  <button onClick={() => setExpandedId(isExpanded ? null : credit.id!)} className="p-2 rounded-xl hover:opacity-70">
                    {isExpanded ? <ChevronUp size={16} style={{ opacity: 0.4 }} /> : <ChevronDown size={16} style={{ opacity: 0.4 }} />}
                  </button>
                </div>
              </div>
              {isExpanded && (
                <div className="border-t p-4 space-y-3" style={{ borderColor: 'var(--line)', background: 'var(--card2)' }}>
                  {credit.items.length > 0 && (
                    <div>
                      <div className="text-[9px] font-black uppercase tracking-widest mb-2" style={{ opacity: 0.4 }}>ပစ္စည်းများ</div>
                      {credit.items.map((item, i) => (
                        <div key={i} className="flex justify-between text-xs">
                          <span style={{ color: 'var(--ink2)' }}>{item.name} × {item.quantity}</span>
                          <span className="font-mono font-bold">{((item.price - item.discountAmount) * item.quantity).toLocaleString()} MMK</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {payments.length > 0 && (
                    <div>
                      <div className="text-[9px] font-black uppercase tracking-widest mb-2" style={{ opacity: 0.4 }}>ပေးချေမှု မှတ်တမ်း</div>
                      {payments.map(p => (
                        <div key={p.id} className="flex items-center justify-between bg-emerald-50 rounded-xl px-3 py-2 mb-1">
                          <div><span className="text-xs font-black text-emerald-700">{p.amount.toLocaleString()} MMK</span>{p.note && <span className="text-[9px] opacity-50 ml-2">{p.note}</span>}</div>
                          <div className="text-[9px] opacity-40 font-mono">{format(p.createdAt, 'dd/MM HH:mm')} · {p.createdBy}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {!isPurchase && (
                    <button onClick={() => { void printCreditReprint(credit); }}
                      className="w-full py-2.5 rounded-xl font-black uppercase tracking-widest text-xs border flex items-center justify-center gap-2"
                      style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
                      <Printer size={14} /> ပြေစာ ပြန်ထုတ်မည် (REPRINT)
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Pay Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setPayModal(null)} />
          <div className="relative w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4 border" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <div className="flex justify-between items-center">
              <h2 className="font-display italic text-xl" style={{ color: 'var(--ink)' }}>{payModal.creditType === 'purchase' ? 'ငွေပေးချေမည်' : 'ကြွေးပြန်ဆပ်မည်'}</h2>
              <button onClick={() => setPayModal(null)} className="p-1.5 rounded-full hover:opacity-70"><X size={20} style={{ color: 'var(--ink)' }} /></button>
            </div>
            <div className="rounded-2xl p-4 space-y-2" style={{ background: 'var(--card2)' }}>
              <div className="font-bold" style={{ color: 'var(--ink)' }}>{payModal.customerName}</div>
              <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{payModal.customerPhone}</div>
              <div className="border-t pt-3 space-y-1.5" style={{ borderColor: 'var(--line)' }}>
                <div className="flex justify-between text-sm"><span style={{ opacity: 0.6 }}>စုစုပေါင်း</span><span className="font-mono font-black" style={{ color: 'var(--ink)' }}>{payModal.total.toLocaleString()} MMK</span></div>
                {payModal.paidAmount > 0 && <div className="flex justify-between text-sm"><span style={{ opacity: 0.6 }}>ပေးပြီး</span><span className="font-mono text-emerald-600">+{payModal.paidAmount.toLocaleString()} MMK</span></div>}
                <div className="flex justify-between text-sm font-black border-t pt-2" style={{ borderColor: 'var(--line)' }}><span>ကျန်ရှိသော</span><span className="font-mono text-red-500">{(payModal.total - payModal.paidAmount).toLocaleString()} MMK</span></div>
              </div>
            </div>
            <div>
              <label className="text-[9px] font-black uppercase tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>ပမာဏ (MMK)</label>
              <input type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)} placeholder="0" autoFocus
                className="w-full rounded-xl py-4 px-4 font-mono font-black text-xl focus:outline-none" style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }} />
            </div>
            <div>
              <label className="text-[9px] font-black uppercase tracking-widest mb-1 block" style={{ color: 'var(--gold)', opacity: 0.8 }}>မှတ်ချက်</label>
              <input value={payNote} onChange={e => setPayNote(e.target.value)} placeholder="ဥပမာ — KPay ဖြင့် လွှဲ"
                className="w-full rounded-xl py-3 px-4 text-sm focus:outline-none" style={{ background: 'var(--card2)', color: 'var(--ink)', border: '1px solid var(--line)' }} />
            </div>
            <div className="flex gap-3">
              <button onClick={() => setPayModal(null)} className="flex-1 py-3.5 rounded-xl font-black uppercase tracking-widest text-xs border" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>မလုပ်ပါ</button>
              <button onClick={handlePayment} disabled={!payAmount || parseFloat(payAmount) <= 0}
                className="flex-1 py-3.5 rounded-xl font-black uppercase tracking-widest text-xs disabled:opacity-40"
                style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
                {payModal.creditType === 'purchase' ? 'ငွေပေးမည်' : 'ငွေလက်ခံမည်'}
              </button>
            </div>
          </div>
        </div>
      )}

  <AddPurchaseModal open={addOpen} onClose={() => setAddOpen(false)} session={session ?? null} />
    </div>
  );
}