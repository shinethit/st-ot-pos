'use client';

import React, { useState, useMemo } from 'react';
import { db } from '@/lib/db';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, Legend,
} from 'recharts';
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval,
  startOfDay, subDays, startOfWeek, endOfWeek,
} from 'date-fns';
import {
  TrendingUp, PieChart as PieIcon, Trophy, Calendar,
  Users, BarChart2, SunMedium, Package, Download,
} from 'lucide-react';

const COLORS = ['#2C2420', '#8B6B4F', '#C5A880', '#D4C4B7', '#E4D8CC', '#F5E6D3'];

type TabId = 'sales' | 'staff' | 'eod';

function StatCard({ label, value, unit, color = '#2C2420', sub }: {
  label: string; value: string | number; unit?: string; color?: string; sub?: string;
}) {
  return (
    <div className="bg-white p-5 rounded-2xl border border-[#2C2420]/10 shadow-sm">
      <div className="text-[9px] font-black uppercase tracking-widest opacity-40 mb-2" style={{ color }}>
        {label}
      </div>
      <div className="font-mono font-black text-2xl" style={{ color }}>{value}</div>
      {unit && <div className="text-[9px] opacity-40 font-bold mt-0.5">{unit}</div>}
      {sub && <div className="text-[9px] font-bold mt-1 opacity-50">{sub}</div>}
    </div>
  );
}

// ── End-of-Day Summary ─────────────────────────────────────────
function EodSummary({ sales, date }: { sales: ReturnType<typeof useLiveQuery>; date: Date }) {
  const todayStart = startOfDay(date).getTime();
  const todayEnd = todayStart + 86400000;

  const todaySales = useMemo(() =>
    (sales as { total: number; paymentMethod: string; createdBy: string; items: { name: string; quantity: number }[]; pointsEarned: number; isReturn?: boolean }[] || [])
      .filter(s => s.createdAt >= todayStart && s.createdAt < todayEnd && !s.isReturn),
    [sales, todayStart, todayEnd]
  );

  const totals = useMemo(() => {
    const cash = todaySales.filter(s => s.paymentMethod === 'cash').reduce((s, sale) => s + sale.total, 0);
    const kpay = todaySales.filter(s => s.paymentMethod === 'kpay').reduce((s, sale) => s + sale.total, 0);
    const card = todaySales.filter(s => s.paymentMethod === 'card').reduce((s, sale) => s + sale.total, 0);
    const total = cash + kpay + card;
    const txCount = todaySales.length;
    const avgTx = txCount > 0 ? Math.round(total / txCount) : 0;
    const pointsGiven = todaySales.reduce((s, sale) => s + (sale.pointsEarned || 0), 0);

    // Top items today
    const itemMap: Record<string, number> = {};
    todaySales.forEach(s => s.items.forEach((i: { name: string; quantity: number }) => {
      itemMap[i.name] = (itemMap[i.name] || 0) + i.quantity;
    }));
    const topItems = Object.entries(itemMap).sort((a, b) => b[1] - a[1]).slice(0, 5);

    // Staff breakdown
    const staffMap: Record<string, { count: number; total: number }> = {};
    todaySales.forEach(s => {
      const by = s.createdBy || 'unknown';
      if (!staffMap[by]) staffMap[by] = { count: 0, total: 0 };
      staffMap[by].count++;
      staffMap[by].total += s.total;
    });

    return { cash, kpay, card, total, txCount, avgTx, pointsGiven, topItems, staffMap };
  }, [todaySales]);

  const printEod = () => {
    const d = format(date, 'dd/MM/yyyy');
    const html = `<!DOCTYPE html><html><head><title>EOD ${d}</title>
<style>body{font-family:monospace;font-size:13px;padding:16px;max-width:400px;margin:0 auto}
.c{text-align:center}.b{font-weight:bold}.line{border-top:1px dashed #000;margin:6px 0}
.row{display:flex;justify-content:space-between}@page{margin:10mm}</style></head><body>
<div class="c b" style="font-size:16px">နေ့ပိတ် အစီရင်ခံစာ</div>
<div class="c">${d}</div>
<div class="line"></div>
<div class="row"><span>ငွေသား:</span><span>${totals.cash.toLocaleString()} MMK</span></div>
<div class="row"><span>KPay:</span><span>${totals.kpay.toLocaleString()} MMK</span></div>
<div class="row"><span>Card:</span><span>${totals.card.toLocaleString()} MMK</span></div>
<div class="line"></div>
<div class="row b"><span>စုစုပေါင်း:</span><span>${totals.total.toLocaleString()} MMK</span></div>
<div class="row"><span>အရောင်းကြိမ်:</span><span>${totals.txCount} ကြိမ်</span></div>
<div class="row"><span>ပျမ်းမျှ:</span><span>${totals.avgTx.toLocaleString()} MMK</span></div>
<div class="line"></div>
${Object.entries(totals.staffMap).map(([name, d]) =>
  `<div class="row"><span>${name}:</span><span>${d.count}ကြိမ် / ${d.total.toLocaleString()}</span></div>`
).join('')}
<div class="line"></div>
<div class="c b">အရောင်းရဆုံး ပစ္စည်းများ</div>
${totals.topItems.map(([name, qty]) => `<div class="row"><span>${name}</span><span>${qty}</span></div>`).join('')}
</body></html>`;
    const win = window.open('', '_blank', 'width=440,height=600');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    setTimeout(() => win.print(), 300);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display italic text-2xl text-[#2C2420]">
          {format(date, 'dd/MM/yyyy')} — နေ့ပိတ်
        </h2>
        <button onClick={printEod}
          className="flex items-center gap-2 px-4 py-2 bg-[#2C2420] text-[#FDFCF8] rounded-xl text-xs font-black uppercase tracking-widest hover:bg-[#8B6B4F] transition-colors">
          Print EOD
        </button>
      </div>

      {/* Payment breakdown */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="စုစုပေါင်း" value={totals.total.toLocaleString()} unit="MMK" color="#2C2420" />
        <StatCard label="ငွေသား" value={totals.cash.toLocaleString()} unit="MMK" />
        <StatCard label="KPay" value={totals.kpay.toLocaleString()} unit="MMK" color="#16a34a" />
        <StatCard label="Card" value={totals.card.toLocaleString()} unit="MMK" color="#2563eb" />
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatCard label="အရောင်းကြိမ်" value={totals.txCount} unit="ကြိမ်" />
        <StatCard label="ပျမ်းမျှ" value={totals.avgTx.toLocaleString()} unit="MMK/ကြိမ်" />
        <StatCard label="Points ပေးသည်" value={totals.pointsGiven} unit="pts" color="#C5A880" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Staff breakdown */}
        <div className="bg-white rounded-2xl border border-[#2C2420]/10 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2C2420]/5 flex items-center gap-2">
            <Users size={16} className="text-[#8B6B4F]" />
            <span className="font-black text-sm text-[#2C2420]">ဝန်ထမ်းအလိုက်</span>
          </div>
          <div className="divide-y divide-[#2C2420]/5">
            {Object.entries(totals.staffMap).length === 0 ? (
              <div className="p-6 text-center opacity-20 italic text-sm">မရှိသေးပါ</div>
            ) : Object.entries(totals.staffMap)
              .sort((a, b) => b[1].total - a[1].total)
              .map(([name, data]) => (
                <div key={name} className="px-5 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#2C2420]/10 flex items-center justify-center font-black text-xs">
                      {name[0]?.toUpperCase()}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-[#2C2420]">{name}</div>
                      <div className="text-[9px] opacity-40">{data.count} ကြိမ်</div>
                    </div>
                  </div>
                  <div className="font-mono font-black text-sm text-[#8B6B4F]">
                    {data.total.toLocaleString()} MMK
                  </div>
                </div>
              ))}
          </div>
        </div>

        {/* Top items today */}
        <div className="bg-white rounded-2xl border border-[#2C2420]/10 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2C2420]/5 flex items-center gap-2">
            <Package size={16} className="text-[#8B6B4F]" />
            <span className="font-black text-sm text-[#2C2420]">ယနေ့ အရောင်းရဆုံး</span>
          </div>
          <div className="divide-y divide-[#2C2420]/5">
            {totals.topItems.length === 0 ? (
              <div className="p-6 text-center opacity-20 italic text-sm">မရှိသေးပါ</div>
            ) : totals.topItems.map(([name, qty], i) => (
              <div key={name} className="px-5 py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="w-5 text-[10px] font-black opacity-30 tabular-nums">{i + 1}</span>
                  <span className="text-sm text-[#2C2420] font-bold truncate max-w-[150px]">{name}</span>
                </div>
                <span className="font-mono font-black text-sm text-[#8B6B4F]">{qty} ခု</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Staff Performance ──────────────────────────────────────────
function StaffAnalysis({ sales }: { sales: ReturnType<typeof useLiveQuery> }) {
  const staffData = useMemo(() => {
    const map: Record<string, { name: string; count: number; total: number; avgTx: number; days: Set<string> }> = {};
    (sales as { total: number; createdBy: string; createdAt: number; isReturn?: boolean }[] || [])
      .filter(s => !s.isReturn)
      .forEach(s => {
        const by = s.createdBy || 'unknown';
        if (!map[by]) map[by] = { name: by, count: 0, total: 0, avgTx: 0, days: new Set() };
        map[by].count++;
        map[by].total += s.total;
        map[by].days.add(format(s.createdAt, 'yyyy-MM-dd'));
      });

    return Object.values(map).map(d => ({
      ...d,
      avgTx: d.count > 0 ? Math.round(d.total / d.count) : 0,
      activeDays: d.days.size,
    })).sort((a, b) => b.total - a.total);
  }, [sales]);

  const chartData = staffData.map(d => ({ name: d.name, ရောင်းငွေ: d.total, ကြိမ်: d.count }));

  return (
    <div className="space-y-6">
      {/* Bar chart */}
      {chartData.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#2C2420]/10 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-5">
            <BarChart2 size={16} className="text-[#8B6B4F]" />
            <span className="font-black text-sm text-[#2C2420]">ဝန်ထမ်းအလိုက် ရောင်းငွေ</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(44,36,32,0.05)" />
                <XAxis type="number" axisLine={false} tickLine={false}
                  tick={{ fontSize: 9, fontWeight: 900, opacity: 0.4 }}
                  tickFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)} />
                <YAxis type="category" dataKey="name" axisLine={false} tickLine={false}
                  tick={{ fontSize: 11, fontWeight: 900 }} width={60} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#2C2420', border: 'none', borderRadius: '12px', color: '#FDFCF8', fontSize: 11 }}
                  formatter={(v: number) => [`${v.toLocaleString()} MMK`, 'ရောင်းငွေ']} />
                <Bar dataKey="ရောင်းငွေ" fill="#8B6B4F" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Staff cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {staffData.length === 0 ? (
          <div className="col-span-2 py-16 text-center opacity-20 italic font-display text-xl">ဒေတာ မရှိသေးပါ</div>
        ) : staffData.map((staff, i) => (
          <div key={staff.name} className="bg-white rounded-2xl border border-[#2C2420]/10 shadow-sm overflow-hidden">
            <div className={`px-5 py-3 flex items-center gap-3 ${i === 0 ? 'bg-[#C5A880]/10' : 'bg-[#2C2420]/3'}`}>
              <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm ${i === 0 ? 'bg-[#C5A880] text-[#2C2420]' : 'bg-[#2C2420]/10 text-[#2C2420]'}`}>
                {staff.name[0]?.toUpperCase()}
              </div>
              <div className="flex-1">
                <div className="font-black text-sm text-[#2C2420]">{staff.name}</div>
                {i === 0 && <div className="text-[8px] font-black text-[#C5A880] uppercase tracking-widest">🏆 အကောင်းဆုံး</div>}
              </div>
              <div className="text-right">
                <div className="font-mono font-black text-base text-[#8B6B4F]">{staff.total.toLocaleString()}</div>
                <div className="text-[8px] opacity-40 font-bold">MMK</div>
              </div>
            </div>
            <div className="grid grid-cols-3 divide-x divide-[#2C2420]/5 text-center">
              {[
                { label: 'ကြိမ်', value: staff.count },
                { label: 'ပျမ်းမျှ', value: `${(staff.avgTx / 1000).toFixed(1)}k` },
                { label: 'ရက်', value: staff.activeDays },
              ].map(d => (
                <div key={d.label} className="py-3">
                  <div className="font-mono font-black text-base text-[#2C2420]">{d.value}</div>
                  <div className="text-[8px] uppercase tracking-widest opacity-40 font-black">{d.label}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


// ── Export helpers ────────────────────────────────────────────
function exportCSV(data: Record<string, unknown>[], filename: string) {
  if (!data.length) return;
  const headers = Object.keys(data[0]);
  const rows = data.map(row => headers.map(h => JSON.stringify(row[h] ?? '')).join(','));
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click(); URL.revokeObjectURL(url);
}

function exportSalesReport(sales: { createdAt: number; total: number; subtotal: number; discountAmount: number; paymentMethod: string; createdBy: string; items: { name: string; quantity: number; price: number }[] }[], filename: string) {
  const rows = sales.flatMap(s =>
    s.items.map(i => ({
      Date: format(s.createdAt, 'dd/MM/yyyy HH:mm'),
      SaleId: String(s.createdAt),
      Item: i.name,
      Qty: i.quantity,
      Price: i.price,
      Subtotal: i.price * i.quantity,
      PaymentMethod: s.paymentMethod,
      StaffName: s.createdBy,
      TotalSale: s.total,
    }))
  );
  exportCSV(rows, filename);
}

function exportStaffReport(sales: { createdAt: number; total: number; createdBy: string; isReturn?: boolean }[], filename: string) {
  const map: Record<string, { name: string; count: number; total: number }> = {};
  sales.filter(s => !s.isReturn).forEach(s => {
    const by = s.createdBy || 'unknown';
    if (!map[by]) map[by] = { name: by, count: 0, total: 0 };
    map[by].count++; map[by].total += s.total;
  });
  const rows = Object.values(map).map(d => ({
    StaffName: d.name,
    TransactionCount: d.count,
    TotalSales: d.total,
    AvgPerTransaction: d.count > 0 ? Math.round(d.total / d.count) : 0,
  }));
  exportCSV(rows, filename);
}

// ══════════════════════════════════════════════════════════════
export default function AnalysisPage() {
  const [activeTab, setActiveTab] = useState<TabId>('sales');
  const [dateRange, setDateRange] = useState<'today' | 'week' | 'month' | 'custom'>('month');
  const [eodDate, setEodDate] = useState(new Date());

  const rangeStart = useMemo(() => {
    const now = new Date();
    if (dateRange === 'today') return startOfDay(now).getTime();
    if (dateRange === 'week') return startOfWeek(now, { weekStartsOn: 1 }).getTime();
    return startOfMonth(now).getTime();
  }, [dateRange]);

  const rangeEnd = useMemo(() => {
    if (dateRange === 'month') return endOfMonth(new Date()).getTime();
    return Date.now();
  }, [dateRange]);

  const sales = useLiveQuery(() =>
    db.sales.where('createdAt').between(rangeStart, rangeEnd).toArray()
  , [rangeStart, rangeEnd]);

  const allSalesThisMonth = useLiveQuery(() =>
    db.sales.where('createdAt').between(startOfMonth(new Date()).getTime(), endOfMonth(new Date()).getTime()).toArray()
  );

  const products = useLiveQuery(() => db.products.toArray());

  // ── Sales tab data ─────────────────────────────────────────
  const normalSales = useMemo(() =>
    (sales || []).filter(s => !(s as { isReturn?: boolean }).isReturn), [sales]);

  const monthlyTrend = useMemo(() => {
    const monthStart = startOfMonth(new Date());
    const monthEnd = endOfMonth(new Date());
    return eachDayOfInterval({ start: monthStart, end: monthEnd }).map(day => {
      const dayStart = day.getTime();
      const dayEnd = dayStart + 86400000;
      const daySales = (allSalesThisMonth || []).filter(s =>
        s.createdAt >= dayStart && s.createdAt < dayEnd && !(s as { isReturn?: boolean }).isReturn
      );
      return { date: format(day, 'd'), total: daySales.reduce((sum, s) => sum + s.total, 0) };
    });
  }, [allSalesThisMonth]);

  const categoryData = useMemo(() =>
    (products || []).reduce((acc: { name: string; value: number }[], p) => {
      const ex = acc.find(i => i.name === p.category);
      if (ex) ex.value++; else acc.push({ name: p.category, value: 1 });
      return acc;
    }, []), [products]);

  const topProducts = useMemo(() => {
    const map: Record<string, number> = {};
    normalSales.forEach(s => s.items.forEach(i => { map[i.name] = (map[i.name] || 0) + i.quantity; }));
    return Object.entries(map).map(([name, qty]) => ({ name, quantity: qty }))
      .sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  }, [normalSales]);

  const totalRevenue = useMemo(() => normalSales.reduce((s, sale) => s + sale.total, 0), [normalSales]);
  const avgTx = normalSales.length > 0 ? Math.round(totalRevenue / normalSales.length) : 0;

  const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'sales', label: 'ရောင်းအား', icon: <TrendingUp size={14} /> },
    { id: 'staff', label: 'ဝန်ထမ်း', icon: <Users size={14} /> },
    { id: 'eod', label: 'နေ့ပိတ်', icon: <SunMedium size={14} /> },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display italic text-3xl md:text-4xl mb-1 text-[#2C2420]">Analysis</h1>
          <p className="opacity-40 text-[9px] font-black uppercase tracking-widest text-[#8B6B4F]">Sales Analysis</p>
        </div>
        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-[#8B6B4F] shrink-0" />
          <span className="text-xs font-black uppercase tracking-widest text-[#2C2420] opacity-60">
            {format(new Date(), 'MMMM yyyy')}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-[#2C2420]/5 p-1 rounded-2xl w-fit">
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl font-black uppercase tracking-widest text-[10px] transition-colors ${
              activeTab === tab.id ? 'bg-[#2C2420] text-[#FDFCF8]' : 'text-[#2C2420]/50 hover:text-[#2C2420]'
            }`}>
            {tab.icon}{tab.label}
          </button>
        ))}
      </div>

      {/* ── Tab: Sales ── */}
      {activeTab === 'sales' && (
        <div className="space-y-5">
          {/* Date range + export */}
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <div className="flex gap-2 flex-wrap">
            {(['today', 'week', 'month'] as const).map(r => (
              <button key={r} onClick={() => setDateRange(r)}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors border ${
                  dateRange === r ? 'bg-[#2C2420] text-[#FDFCF8] border-[#2C2420]' : 'bg-white border-[#2C2420]/10 text-[#2C2420]/50 hover:border-[#8B6B4F]/40'
                }`}>
                {r === 'today' ? 'ယနေ့' : r === 'week' ? 'ဤရက်သတ္တပတ်' : 'ဤလ'}
              </button>
            ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => exportSalesReport(normalSales as Parameters<typeof exportSalesReport>[0], `sales-${format(new Date(), 'yyyy-MM-dd')}.csv`)}
                className="flex items-center gap-1.5 px-3 py-2 bg-white border border-[#2C2420]/10 rounded-xl text-[10px] font-black uppercase tracking-widest text-[#2C2420]/60 hover:text-[#2C2420] hover:border-[#8B6B4F]/40 transition-colors shadow-sm">
                <Download size={12} /> CSV
              </button>
              <button onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3 py-2 bg-white border border-[#2C2420]/10 rounded-xl text-[10px] font-black uppercase tracking-widest text-[#2C2420]/60 hover:text-[#2C2420] hover:border-[#8B6B4F]/40 transition-colors shadow-sm">
                <Download size={12} /> Print
              </button>
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="စုစုပေါင်းရောင်းငွေ" value={totalRevenue.toLocaleString()} unit="MMK" color="#2C2420" />
            <StatCard label="ရောင်းကြိမ်" value={normalSales.length} unit="ကြိမ်" />
            <StatCard label="ပျမ်းမျှ" value={avgTx.toLocaleString()} unit="MMK/ကြိမ်" color="#8B6B4F" />
            <StatCard label="ပစ္စည်းအမျိုး" value={products?.length || 0} unit="မျိုး" color="#C5A880" />
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Monthly trend */}
            <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-[#2C2420]/10 shadow-sm">
              <div className="flex items-center gap-2 mb-5">
                <div className="p-2 bg-[#2C2420]/5 rounded-xl text-[#2C2420]"><TrendingUp size={16} /></div>
                <h3 className="font-display italic text-lg">လစဉ် ရောင်းအား</h3>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(44,36,32,0.05)" />
                    <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 9, fontWeight: 900, opacity: 0.4 }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fontWeight: 900, opacity: 0.4 }}
                      tickFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)} />
                    <Tooltip contentStyle={{ backgroundColor: '#2C2420', border: 'none', borderRadius: '12px', color: '#FDFCF8', fontSize: 11 }}
                      formatter={(v: number) => [`${v.toLocaleString()} MMK`]} />
                    <Bar dataKey="total" fill="#8B6B4F" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Category pie */}
            <div className="bg-white p-5 rounded-2xl border border-[#2C2420]/10 shadow-sm">
              <div className="flex items-center gap-2 mb-5">
                <div className="p-2 bg-[#8B6B4F]/10 rounded-xl text-[#8B6B4F]"><PieIcon size={16} /></div>
                <h3 className="font-display italic text-lg">ပစ္စည်းအမျိုးအစား</h3>
              </div>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryData} cx="50%" cy="50%" innerRadius={45} outerRadius={65} paddingAngle={6} dataKey="value">
                      {categoryData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: '#2C2420', border: 'none', borderRadius: '12px', color: '#FDFCF8', fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 space-y-1.5">
                {categoryData.slice(0, 4).map((cat, i) => (
                  <div key={cat.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                      <span className="text-[10px] font-black opacity-50 truncate max-w-[100px]">{cat.name}</span>
                    </div>
                    <span className="font-mono font-black text-xs">{cat.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Top products */}
          <div className="bg-white p-5 rounded-2xl border border-[#2C2420]/10 shadow-sm">
            <div className="flex items-center gap-2 mb-5">
              <div className="p-2 bg-[#C5A880]/10 rounded-xl text-[#C5A880]"><Trophy size={16} /></div>
              <h3 className="font-display italic text-lg">အရောင်းရဆုံး ပစ္စည်းများ</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              {topProducts.map((p, i) => (
                <div key={p.name} className="bg-[#2C2420]/5 rounded-2xl p-4 relative overflow-hidden group hover:bg-[#2C2420] transition-all duration-300">
                  <div className="absolute -right-2 -bottom-4 text-6xl font-display italic opacity-5 group-hover:opacity-10 text-[#FDFCF8]">{i + 1}</div>
                  <div className="relative">
                    <div className="text-[8px] uppercase font-black opacity-40 mb-1 group-hover:text-[#C5A880]/60 group-hover:opacity-100">#{i + 1}</div>
                    <div className="font-bold text-xs mb-3 line-clamp-2 group-hover:text-[#FDFCF8]">{p.name}</div>
                    <div className="font-mono font-black text-2xl text-[#8B6B4F] group-hover:text-[#C5A880]">{p.quantity}</div>
                    <div className="text-[8px] opacity-40 group-hover:text-[#FDFCF8]/40 font-black">ခု</div>
                  </div>
                </div>
              ))}
              {topProducts.length === 0 && (
                <div className="col-span-5 py-12 text-center opacity-20 italic font-display text-xl">ဒေတာ မရှိသေးပါ</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Tab: Staff ── */}
      {activeTab === 'staff' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 items-center justify-between">
            <div className="flex gap-2">
            {(['today', 'week', 'month'] as const).map(r => (
              <button key={r} onClick={() => setDateRange(r)}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors border ${
                  dateRange === r ? 'bg-[#2C2420] text-[#FDFCF8] border-[#2C2420]' : 'bg-white border-[#2C2420]/10 text-[#2C2420]/50'
                }`}>
                {r === 'today' ? 'ယနေ့' : r === 'week' ? 'ဤရက်သတ္တ' : 'ဤလ'}
              </button>
            ))}
            </div>
            <button onClick={() => exportStaffReport(sales as Parameters<typeof exportStaffReport>[0], `staff-${format(new Date(), 'yyyy-MM-dd')}.csv`)}
              className="flex items-center gap-1.5 px-3 py-2 bg-white border border-[#2C2420]/10 rounded-xl text-[10px] font-black uppercase tracking-widest text-[#2C2420]/60 hover:text-[#2C2420] hover:border-[#8B6B4F]/40 transition-colors shadow-sm">
              <Download size={12} /> Staff CSV
            </button>
          </div>
          <StaffAnalysis sales={sales} />
        </div>
      )}

      {/* ── Tab: EOD ── */}
      {activeTab === 'eod' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <label className="text-[9px] font-black uppercase tracking-widest opacity-40">ရက်စွဲ</label>
            <input type="date" value={format(eodDate, 'yyyy-MM-dd')}
              onChange={e => setEodDate(e.target.value ? new Date(e.target.value) : new Date())}
              className="bg-white border border-[#2C2420]/10 rounded-xl py-2 px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#8B6B4F]/20" />
          </div>
          <EodSummary sales={allSalesThisMonth} date={eodDate} />
        </div>
      )}
    </div>
  );
}
