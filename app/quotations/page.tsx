'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { db, type Quotation, getSettings } from '@/lib/db';
import { formatQty } from '@/lib/stock';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import { Search, X, FileText, Printer, Edit2, Trash2, Copy } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useRouter } from 'next/navigation';

// Same escaping as printReceipt/printKitchenTicket (§I-5): user-entered
// names must never break out of the printed HTML.
function escapeHtml(s: string): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Expiry is evaluated at read time (§H.3): a draft/sent/accepted row
// past validUntil is TREATED as expired everywhere.
function effectiveStatus(q: Quotation): Quotation['status'] {
  if ((q.status === 'draft' || q.status === 'sent' || q.status === 'accepted') && q.validUntil < Date.now()) return 'expired';
  return q.status;
}

const STATUS_LABEL: Record<Quotation['status'], string> = {
  draft: 'မူကြမ်း',
  sent: 'ပို့ပြီး',
  accepted: 'လက်ခံပြီး',
  expired: 'သက်တမ်းကုန်',
  converted: 'အသုံးပြုပြီး',
};

const STATUS_STYLE: Record<Quotation['status'], { background: string; color: string }> = {
  draft: { background: 'var(--gold-dim)', color: 'var(--gold)' },
  sent: { background: 'var(--card2)', color: 'var(--ink2)' },
  accepted: { background: '#ECFDF5', color: '#047857' },
  expired: { background: '#F3F4F6', color: '#9CA3AF' },
  converted: { background: '#F5F3FF', color: '#6D28D9' },
};

async function printQuotation(q: Quotation) {
  const settings = await getSettings();
  const paperWidths: Record<string, string> = { '80mm': '80mm', '58mm': '58mm', 'a5': '148mm' };
  const w = paperWidths[settings.paperSize] ?? '80mm';
  const fontSize = settings.paperSize === '58mm' ? '11px' : '13px';
  const orderTypeLabel = q.orderType === 'dine-in' ? 'ဆိုင်မှာစား' : q.orderType === 'takeaway' ? 'ယူသွားမည်' : q.orderType === 'delivery' ? 'ပို့ဆောင်မည်' : '';
  let itemsHtml = '';
  for (const i of q.items) {
    itemsHtml += '<div class="row"><span>' + escapeHtml(i.name) + ' ×' + formatQty(i.quantity) + '</span><span>' + (i.isGift ? 'FOC' : ((i.price - i.discountAmount) * i.quantity).toLocaleString() + ' MMK') + '</span></div>';
    for (const m of i.modifiers ?? []) {
      itemsHtml += '<div class="row sub"><span>  + ' + escapeHtml(m.optionName) + '</span><span>' + (m.priceDelta > 0 ? m.priceDelta.toLocaleString() + ' MMK' : 'ပါဝင်') + '</span></div>';
    }
    if (i.area) {
      itemsHtml += '<div class="row sub"><span>' + i.area.widthFt + ' ft × ' + i.area.lengthFt + ' ft = ' + i.area.sqFt + ' sq ft @ ' + i.area.ratePerSqFt + '/sq ft</span><span></span></div>';
    }
  }
  const html = '<!DOCTYPE html><html><head><title>Quotation</title>'
    + '<style>@page { size: ' + w + ' auto; margin: 4mm; } * { box-sizing: border-box; } body { font-family: "Courier New", monospace; font-size: ' + fontSize + '; width: ' + w + '; margin: 0 auto; padding: 6px; background: #fff; } .c { text-align: center; } .b { font-weight: bold; } .line { border-top: 1px dashed #000; margin: 5px 0; } .row { display: flex; justify-content: space-between; gap: 8px; } .row span:last-child { text-align: right; white-space: nowrap; } .row.sub span:first-child { padding-left: 10px; } img.logo { max-width: 65%; max-height: 55px; object-fit: contain; display: block; margin: 0 auto 4px; }</style></head><body>'
    + ((settings.shopLogoUrl || settings.shopLogo) ? '<img class="logo" src="' + (settings.shopLogoUrl || settings.shopLogo) + '" />' : '')
    + '<div class="c b">' + escapeHtml(settings.shopName) + '</div>'
    + '<div class="c b">Quotation / ဈေးနှုန်းစာရင်း</div>'
    + (settings.shopAddress ? '<div class="c" style="font-size:0.9em">' + escapeHtml(settings.shopAddress) + '</div>' : '')
    + (settings.shopPhone ? '<div class="c" style="font-size:0.9em">Ph: ' + escapeHtml(settings.shopPhone) + '</div>' : '')
    + '<div class="line"></div>'
    + '<div class="row"><span>နံပါတ်:</span><span>' + escapeHtml(q.quoteNo) + '</span></div>'
    + '<div class="row"><span>ရက်စွဲ:</span><span>' + format(q.createdAt, 'dd/MM/yyyy HH:mm') + '</span></div>'
    + '<div class="row"><span>ရောင်းသူ:</span><span>' + escapeHtml(q.createdBy) + '</span></div>'
    + (q.customerName ? '<div class="row"><span>ဝယ်သူ:</span><span>' + escapeHtml(q.customerName) + (q.customerPhone ? ' (' + escapeHtml(q.customerPhone) + ')' : '') + '</span></div>' : '')
    + (q.tableName || q.orderType ? '<div class="row"><span>စားပွဲ:</span><span>' + escapeHtml(q.tableName ?? '') + (q.tableName && q.orderType ? ' · ' : '') + orderTypeLabel + '</span></div>' : '')
    + '<div class="line"></div>'
    + itemsHtml
    + '<div class="line"></div>'
    + '<div class="row"><span>အသားတင်:</span><span>' + q.subtotal.toLocaleString() + ' MMK</span></div>'
    + (q.discountAmount > 0 ? '<div class="row"><span>လျှော့စျေး:</span><span>-' + q.discountAmount.toLocaleString() + ' MMK</span></div>' : '')
    + (q.taxAmount && q.taxAmount > 0 ? '<div class="row"><span>အခွန်:</span><span>' + q.taxAmount.toLocaleString() + ' MMK</span></div>' : '')
    + '<div class="line"></div>'
    + '<div class="row b"><span>ကျသင့်ငွေ</span><span>' + q.total.toLocaleString() + ' MMK</span></div>'
    + '<div class="line"></div>'
    + '<div class="c">ဤဈေးနှုန်း ' + format(q.validUntil, 'dd/MM/yyyy') + ' အထိ အတည်ဖြစ်သည်</div>'
    + (q.notes ? '<div class="c">' + escapeHtml(q.notes) + '</div>' : '')
    + '<div class="line"></div>'
    + '<div class="c">This is an estimate, not a receipt / ဤသည်မှာ ခန့်မှန်းဈေးနှုန်းစာရင်းသာ ဖြစ်ပြီး ငွေလက်ခံဖြတ်ပိုင်းမဟုတ်ပါ</div>'
    + '</body></html>';
  const win = window.open('', '_blank', 'width=440,height=680');
  if (!win) return;
  win.document.write(html);
  win.document.close();
  if (settings.showPrintPreview) {
    setTimeout(() => win.print(), 400);
  }
}

export default function QuotationsPage() {
  const { session } = useAuth();
  const router = useRouter();
  const userRecord = useLiveQuery(
    () => session?.userId ? db.users.get(session.userId) : Promise.resolve(undefined),
    [session?.userId]
  );
  const canDeleteSales = session?.role === 'admin' || (userRecord?.permissions ?? []).includes('delete_sales');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Quotation['status']>('all');
  const [selected, setSelected] = useState<Quotation | null>(null);

  const quotations = useLiveQuery(() => db.quotations.orderBy('createdAt').reverse().toArray());

  // Expiry write-back (§H.3): one idempotent update per row. After the
  // write the live query refreshes and the condition is false, so the
  // effect settles with no loop.
  useEffect(() => {
    if (!quotations) return;
    for (const q of quotations) {
      if (q.id != null && effectiveStatus(q) === 'expired' && q.status !== 'expired') {
        void db.quotations.update(q.id, { status: 'expired', updatedAt: Date.now() });
      }
    }
  }, [quotations]);

  const filtered = useMemo(() => {
    const list = quotations ?? [];
    const s = search.trim().toLowerCase();
    return list.filter(q => {
      if (statusFilter !== 'all' && effectiveStatus(q) !== statusFilter) return false;
      if (!s) return true;
      return q.quoteNo.toLowerCase().includes(s) || (q.customerName ?? '').toLowerCase().includes(s);
    });
  }, [quotations, search, statusFilter]);

  const openEdit = (q: Quotation) => {
    if (effectiveStatus(q) === 'expired') { alert('ဤဈေးနှုန်းစာရင်း သက်တမ်းကုန်သွားပါပြီ — အသစ်ထုတ်ပေးပါ။'); return; }
    sessionStorage.setItem('st-pos:edit-quotation', JSON.stringify({
      quotationId: q.id, items: q.items, tableId: q.tableId, tableName: q.tableName,
      orderType: q.orderType, customerName: q.customerName, customerPhone: q.customerPhone,
      validUntil: q.validUntil, notes: q.notes,
    }));
    router.push('/pos');
  };

  const openConvert = (q: Quotation) => {
    if (q.status === 'converted') { alert('ဤဈေးနှုန်းစာရင်းကို အသုံးပြုပြီးဖြစ်သည်'); return; }
    if (effectiveStatus(q) === 'expired') { alert('ဤဈေးနှုန်းစာရင်း သက်တမ်းကုန်သွားပါပြီ — အသစ်ထုတ်ပေးပါ။'); return; }
    sessionStorage.setItem('st-pos:pending-quotation', JSON.stringify({
      quotationId: q.id, items: q.items, tableId: q.tableId, tableName: q.tableName,
      orderType: q.orderType, customerName: q.customerName, customerPhone: q.customerPhone,
      validUntil: q.validUntil, notes: q.notes,
    }));
    router.push('/pos');
  };

  const markExpired = async (q: Quotation) => {
    if (q.id == null) return;
    await db.quotations.update(q.id, { status: 'expired', updatedAt: Date.now() });
  };

  const deleteQuotation = async (q: Quotation) => {
    if (q.id == null) return;
    if (!confirm('ဈေးနှုန်းစာရင်း ' + q.quoteNo + ' ကို ဖျက်မည်လား?')) return;
    await db.quotations.delete(q.id);
    if (selected?.id === q.id) setSelected(null);
  };

  const copyAsNew = async (q: Quotation) => {
    const quoteNo = 'QT-' + format(new Date(), 'yyyyMMddHHmmss');
    const now = Date.now();
    await db.quotations.add({
      quoteNo,
      items: JSON.parse(JSON.stringify(q.items)),
      subtotal: q.subtotal,
      discountAmount: q.discountAmount,
      discountType: q.discountType,
      discountValue: q.discountValue,
      taxAmount: q.taxAmount,
      total: q.total,
      customerName: q.customerName,
      customerPhone: q.customerPhone,
      tableId: q.tableId,
      tableName: q.tableName,
      orderType: q.orderType,
      validUntil: now + 7 * 24 * 60 * 60 * 1000,
      status: 'draft',
      notes: q.notes,
      createdBy: session?.username ?? 'unknown',
      createdAt: now,
      updatedAt: now,
    });
    alert('ဈေးနှုန်းစာရင်း ' + quoteNo + ' ထုတ်ပြီး');
  };

  const orderTypeLabel = (q: Quotation) => q.orderType === 'dine-in' ? 'ဆိုင်မှာစား' : q.orderType === 'takeaway' ? 'ယူသွားမည်' : q.orderType === 'delivery' ? 'ပို့ဆောင်မည်' : '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display italic text-3xl md:text-4xl mb-1" style={{ color: 'var(--ink)' }}>ဈေးနှုန်းစာရင်း</h1>
        <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: 'var(--gold)', opacity: 0.6 }}>Quotation</p>
      </div>

      <div className="flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2" size={16} style={{ color: 'var(--ink-light)' }} />
          <input type="text" placeholder="နံပါတ်၊ ဝယ်သူအမည်..."
            className="w-full rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none shadow-sm"
            style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as 'all' | Quotation['status'])}
          className="rounded-xl py-3 px-3 text-sm font-bold focus:outline-none shadow-sm"
          style={{ background: 'var(--card)', border: '1px solid var(--line)', color: 'var(--ink)' }}>
          <option value="all">အခြေအနေ အားလုံး</option>
          <option value="draft">မူကြမ်း</option>
          <option value="sent">ပို့ပြီး</option>
          <option value="accepted">လက်ခံပြီး</option>
          <option value="expired">သက်တမ်းကုန်</option>
          <option value="converted">အသုံးပြုပြီး</option>
        </select>
      </div>

      <div className="space-y-2">
        {filtered.length === 0 && (
          <div className="py-12 text-center font-display italic text-xl" style={{ opacity: 0.2 }}>ဈေးနှုန်းစာရင်း မရှိပါ</div>
        )}
        {filtered.map(q => {
          const eff = effectiveStatus(q);
          const convertible = eff === 'draft' || eff === 'sent' || eff === 'accepted';
          const editable = eff === 'draft' || eff === 'sent';
          const deletable = q.status === 'draft' || q.status === 'sent' || q.status === 'expired';
          const copyable = eff === 'expired' || q.status === 'accepted';
          return (
            <div key={q.id} className="rounded-2xl border p-4 shadow-sm" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-black text-sm" style={{ color: 'var(--ink)' }}>{q.quoteNo}</span>
                    <span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded" style={STATUS_STYLE[eff]}>{STATUS_LABEL[eff]}</span>
                  </div>
                  <div className="text-xs truncate mt-1" style={{ color: 'var(--ink2)' }}>
                    {q.customerName || 'ဝယ်သူအမည် မရှိ'}{q.customerPhone ? ' · ' + q.customerPhone : ''}{q.tableName ? ' · ' + q.tableName : ''}{q.orderType ? ' · ' + orderTypeLabel(q) : ''}
                  </div>
                  <div className="text-[9px] font-mono mt-0.5" style={{ color: 'var(--ink-light)' }}>
                    {format(q.createdAt, 'dd/MM/yyyy HH:mm')} · သက်တမ်း {format(q.validUntil, 'dd/MM/yyyy')} အထိ
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono font-black text-sm" style={{ color: 'var(--ink)' }}>{q.total.toLocaleString()} MMK</div>
                </div>
              </div>
              <div className="flex gap-1.5 mt-3 flex-wrap">
                <button onClick={() => setSelected(q)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest border"
                  style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
                  <FileText size={10} /> ကြည့်မည်
                </button>
                <button onClick={() => openConvert(q)} disabled={!convertible}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest disabled:opacity-40"
                  style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
                  ရောင်းချမှုအဖြစ် ပြောင်းမည်
                </button>
                {editable && (
                  <button onClick={() => openEdit(q)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest border"
                    style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
                    <Edit2 size={10} /> ပြင်ဆင်မည်
                  </button>
                )}
                {(q.status === 'sent' || q.status === 'accepted') && eff !== 'expired' && (
                  <button onClick={() => markExpired(q)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest border"
                    style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
                    သက်တမ်းကုန်ကြောင်း မှတ်မည်
                  </button>
                )}
                {copyable && (
                  <button onClick={() => copyAsNew(q)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest border"
                    style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
                    <Copy size={10} /> အသစ်ကူးမည်
                  </button>
                )}
                {deletable && canDeleteSales && (
                  <button onClick={() => deleteQuotation(q)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest text-red-500 border border-red-100">
                    <Trash2 size={10} /> ဖျက်မည်
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSelected(null)} />
          <div className="relative w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto border"
            style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <div className="flex justify-between items-center mb-5">
              <h2 className="font-display italic text-xl" style={{ color: 'var(--ink)' }}>Quotation / ဈေးနှုန်းစာရင်း</h2>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-full hover:opacity-70" style={{ color: 'var(--ink)' }}>
                <X size={20} />
              </button>
            </div>
            <div className="rounded-2xl p-4 mb-4 space-y-1 text-sm" style={{ background: 'var(--card2)' }}>
              <div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>နံပါတ်</span><span className="font-mono font-black" style={{ color: 'var(--ink)' }}>{selected.quoteNo}</span></div>
              <div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>ရက်စွဲ</span><span style={{ color: 'var(--ink)' }}>{format(selected.createdAt, 'dd/MM/yyyy HH:mm')}</span></div>
              <div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>သက်တမ်း</span><span style={{ color: 'var(--ink)' }}>ဤဈေးနှုန်း {format(selected.validUntil, 'dd/MM/yyyy')} အထိ အတည်ဖြစ်သည်</span></div>
              {selected.customerName && (<div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>ဝယ်သူ</span><span style={{ color: 'var(--ink)' }}>{selected.customerName}{selected.customerPhone ? ' (' + selected.customerPhone + ')' : ''}</span></div>)}
              {(selected.tableName || selected.orderType) && (<div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>စားပွဲ</span><span style={{ color: 'var(--ink)' }}>{selected.tableName ?? ''}{selected.tableName && selected.orderType ? ' · ' : ''}{orderTypeLabel(selected)}</span></div>)}
              <div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>အခြေအနေ</span><span className="text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded" style={STATUS_STYLE[effectiveStatus(selected)]}>{STATUS_LABEL[effectiveStatus(selected)]}</span></div>
            </div>
            <div className="rounded-2xl p-4 mb-4 space-y-3" style={{ background: 'var(--card2)' }}>
              {selected.items.map((item, idx) => (
                <div key={item.lineKey ?? item.productId + '-' + idx}>
                  <div className="flex justify-between gap-3">
                    <span className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{item.name} × {formatQty(item.quantity)}</span>
                    <span className="font-mono font-black text-sm shrink-0" style={{ color: 'var(--ink)' }}>{item.isGift ? 'FOC' : ((item.price - item.discountAmount) * item.quantity).toLocaleString()}</span>
                  </div>
                  {(item.modifiers ?? []).length > 0 && (
                    <div className="text-[9px] truncate" style={{ color: 'var(--ink-light)' }}>{item.modifiers!.map(m => m.optionName).join(', ')}</div>
                  )}
                  {item.area && (
                    <div className="text-[9px] font-mono" style={{ color: 'var(--ink-light)' }}>{item.area.widthFt} ft × {item.area.lengthFt} ft = {item.area.sqFt} sq ft @ {item.area.ratePerSqFt}/sq ft</div>
                  )}
                </div>
              ))}
            </div>
            <div className="rounded-2xl p-4 mb-4 space-y-1 text-sm" style={{ background: 'var(--card2)' }}>
              <div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>အသားတင်</span><span style={{ color: 'var(--ink)' }}>{selected.subtotal.toLocaleString()} MMK</span></div>
              {selected.discountAmount > 0 && (<div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>လျှော့စျေး</span><span style={{ color: 'var(--ink)' }}>-{selected.discountAmount.toLocaleString()} MMK</span></div>)}
              {selected.taxAmount != null && selected.taxAmount > 0 && (<div className="flex justify-between"><span style={{ color: 'var(--ink-light)' }}>အခွန်</span><span style={{ color: 'var(--ink)' }}>{selected.taxAmount.toLocaleString()} MMK</span></div>)}
              <div className="flex justify-between font-black"><span style={{ color: 'var(--ink)' }}>ကျသင့်ငွေ</span><span style={{ color: 'var(--ink)' }}>{selected.total.toLocaleString()} MMK</span></div>
            </div>
            {selected.notes && (<p className="text-xs mb-4" style={{ color: 'var(--ink2)' }}>{selected.notes}</p>)}
            <p className="text-[9px] font-bold text-center mb-4" style={{ color: 'var(--ink-light)' }}>This is an estimate, not a receipt / ဤသည်မှာ ခန့်မှန်းဈေးနှုန်းစာရင်းသာ ဖြစ်ပြီး ငွေလက်ခံဖြတ်ပိုင်းမဟုတ်ပါ</p>
            <button onClick={() => printQuotation(selected)}
              className="w-full py-3.5 rounded-xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2"
              style={{ background: 'var(--gold)', color: 'var(--ink)' }}>
              <Printer size={14} /> Print ထုတ်မည်
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
