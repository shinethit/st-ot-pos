'use client';

import React, { useMemo } from 'react';
import { db } from '@/lib/db';
import { formatQty } from '@/lib/stock';
import { useLiveQuery } from 'dexie-react-hooks';
import { Warehouse,
  TrendingUp, ShoppingBag, Users, AlertTriangle,
  ArrowUpRight, ArrowDownRight, History, ChevronRight,
  Package, BookOpen, RotateCcw, Clock, CalendarX,
} from 'lucide-react';
import { differenceInDays } from 'date-fns';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Cell,
} from 'recharts';
import { format, startOfDay, subDays, startOfMonth } from 'date-fns';
import Link from 'next/link';

const LOW_STOCK_THRESHOLD = 10;
const CRITICAL_STOCK_THRESHOLD = 3;

export default function Dashboard() {
  const sevenDaysAgo = useMemo(() => subDays(startOfDay(new Date()), 6).getTime(), []);
  const monthStart = useMemo(() => startOfMonth(new Date()).getTime(), []);

  const sales = useLiveQuery(() =>
    db.sales.where('createdAt').aboveOrEqual(sevenDaysAgo).toArray()
  , [sevenDaysAgo]);

  const recentSales = useLiveQuery(() =>
    db.sales.orderBy('createdAt').reverse().limit(8).toArray()
  );

  const products = useLiveQuery(() => db.products.toArray());
  const customers = useLiveQuery(() => db.customers.toArray());
  const openCredits = useLiveQuery(() =>
    db.credits.filter(c => c.status === 'open' || c.status === 'partial').toArray()
  );

  // ── Stats ──────────────────────────────────────────────────────
  const { today, last7Days, todaySales, totalRevenue, yesterdayRevenue } = useMemo(() => {
    const now = new Date();
    const today = startOfDay(now);
    const yesterday = subDays(today, 1);

    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const date = subDays(now, 6 - i);
      const dayStart = startOfDay(date).getTime();
      const dayEnd = dayStart + 86400000;
      const daySales = (sales || []).filter(s =>
        s.createdAt >= dayStart && s.createdAt < dayEnd &&
        !(s as { isReturn?: boolean }).isReturn
      );
      return {
        name: format(date, 'EEE'),
        sales: daySales.reduce((sum, s) => sum + s.total, 0),
        count: daySales.length,
      };
    });

    const todaySales = (sales || []).filter(s =>
      s.createdAt >= today.getTime() && !(s as { isReturn?: boolean }).isReturn
    );
    const yesterdaySales = (sales || []).filter(s =>
      s.createdAt >= yesterday.getTime() && s.createdAt < today.getTime() &&
      !(s as { isReturn?: boolean }).isReturn
    );

    return {
      today,
      last7Days,
      todaySales,
      totalRevenue: todaySales.reduce((s, sale) => s + sale.total, 0),
      yesterdayRevenue: yesterdaySales.reduce((s, sale) => s + sale.total, 0),
    };
  }, [sales]);

  const revTrend = yesterdayRevenue > 0
    ? Math.round(((totalRevenue - yesterdayRevenue) / yesterdayRevenue) * 100)
    : 0;

  // ── Stock alerts ───────────────────────────────────────────────
  const stockAlerts = useMemo(() => ({
    critical: (products || []).filter(p => !p.isService && p.stock > 0 && p.stock <= CRITICAL_STOCK_THRESHOLD),
    low: (products || []).filter(p => !p.isService && p.stock > CRITICAL_STOCK_THRESHOLD && p.stock < LOW_STOCK_THRESHOLD),
    outOfStock: (products || []).filter(p => !p.isService && p.stock === 0),
  }), [products]);

  const totalAlerts = stockAlerts.critical.length + stockAlerts.low.length + stockAlerts.outOfStock.length;
  // Dead stock — last sale date per product
  const salesAll = useLiveQuery(() => db.sales.toArray());
  const deadStock = useMemo(() => {
    const prods = products || [];
    const now = Date.now();
    return {
      d60:  prods.filter(p => p.stock > 0 && !recentSales?.some(s => s.items.some(i => i.productId === p.id)) && differenceInDays(now, p.updatedAt) >= 60),
      d120: prods.filter(p => p.stock > 0 && !recentSales?.some(s => s.items.some(i => i.productId === p.id)) && differenceInDays(now, p.updatedAt) >= 120),
      d240: prods.filter(p => p.stock > 0 && !recentSales?.some(s => s.items.some(i => i.productId === p.id)) && differenceInDays(now, p.updatedAt) >= 240),
    };
  }, [products, recentSales]);

  // Expiry alerts
  const expiryAlerts = useMemo(() => {
    return (products || []).filter(p => {
      if (!p.expiryDate) return false;
      const days = differenceInDays(new Date(p.expiryDate), new Date());
      return days <= 30;
    }).sort((a, b) => (a.expiryDate ?? 0) - (b.expiryDate ?? 0));
  }, [products]);

  const inventoryValue = useMemo(() => {
    const prods = (products || []).filter(p => !p.isService);
    const costValue  = prods.reduce((s, p) => s + (p.stock * (p.cost || 0)), 0);
    const sellValue  = prods.reduce((s, p) => s + (p.stock * (p.price || 0)), 0);
    const unrealizedProfit = sellValue - costValue;
    return { costValue, sellValue, unrealizedProfit, count: prods.length };
  }, [products]);

  const pendingCreditTotal = useMemo(() =>
    (openCredits || []).reduce((s, c) => s + (c.total - c.paidAmount), 0), [openCredits]);

  const stats = [
    {
      name: 'ယနေ့ ရောင်းငွေ',
      value: `${totalRevenue.toLocaleString()}`,
      unit: 'MMK',
      icon: TrendingUp,
      trend: revTrend !== 0 ? `${revTrend > 0 ? '+' : ''}${revTrend}%` : '—',
      trendUp: revTrend >= 0,
      color: '#8B6B4F',
      href: '/analysis',
    },
    {
      name: 'ယနေ့ ကြိမ်ရေ',
      value: todaySales.length,
      unit: 'ကြိမ်',
      icon: ShoppingBag,
      trend: `${last7Days[last7Days.length - 2]?.count ?? 0} မနေ့က`,
      trendUp: todaySales.length >= (last7Days[last7Days.length - 2]?.count ?? 0),
      color: '#2C2420',
      href: '/analysis',
    },
    {
      name: 'Inventory တန်ဖိုး',
      value: inventoryValue.costValue.toLocaleString(),
      unit: 'MMK',
      icon: Warehouse,
      trend: `+${inventoryValue.unrealizedProfit.toLocaleString()} မြတ်`,
      trendUp: inventoryValue.unrealizedProfit >= 0,
      color: '#166534',
      href: '/inventory',
    },
    {
      name: 'ဝယ်သူ',
      value: customers?.length || 0,
      unit: 'ဦး',
      icon: Users,
      trend: 'စုစုပေါင်း',
      trendUp: true,
      color: '#C5A880',
      href: '/customers',
    },
    {
      name: 'ပစ္စည်းသတိ',
      value: totalAlerts,
      unit: 'မျိုး',
      icon: AlertTriangle,
      trend: totalAlerts > 0 ? 'စစ်ဆေးရန်' : 'အဆင်ပြေ',
      trendUp: totalAlerts === 0,
      color: totalAlerts > 0 ? '#ef4444' : '#10b981',
      href: '/inventory',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-end">
        <div>
          <h1 className="font-display italic text-3xl md:text-5xl mb-1 md:mb-2 text-[#2C2420]" style={{ color: 'var(--ink)' }}>
            Dashboard
          </h1>
          <p className="opacity-40 text-[9px] font-black uppercase tracking-widest text-[#8B6B4F]">
            {format(new Date(), 'EEEE, dd MMMM yyyy')}
          </p>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest opacity-30" style={{ color: 'var(--ink)' }}>
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Online
        </div>
      </div>

      {/* Alert Banners */}
      {stockAlerts.outOfStock.length > 0 && (
        <Link href="/inventory" className="block">
          <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 flex items-center gap-3 hover:bg-red-100 transition-colors">
            <AlertTriangle size={16} className="text-red-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <span className="text-xs font-black text-red-700">ပစ္စည်း {stockAlerts.outOfStock.length} မျိုး ကုန်ဆုံးနေသည် — </span>
              <span className="text-xs text-red-500 truncate">
                {stockAlerts.outOfStock.slice(0, 3).map(p => p.name).join(', ')}
                {stockAlerts.outOfStock.length > 3 ? ` နှင့် ${stockAlerts.outOfStock.length - 3} ခု` : ''}
              </span>
            </div>
            <ChevronRight size={14} className="text-red-400 shrink-0" />
          </div>
        </Link>
      )}
      {stockAlerts.critical.length > 0 && (
        <Link href="/inventory" className="block">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3 hover:bg-amber-100 transition-colors">
            <AlertTriangle size={16} className="text-amber-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <span className="text-xs font-black text-amber-700">Critical stock ({`≤${CRITICAL_STOCK_THRESHOLD}`}) — {stockAlerts.critical.length} မျိုး — </span>
              <span className="text-xs text-amber-600 truncate">
                {stockAlerts.critical.map(p => `${p.name} (${formatQty(p.stock)})`).slice(0, 3).join(', ')}
              </span>
            </div>
            <ChevronRight size={14} className="text-amber-400 shrink-0" />
          </div>
        </Link>
      )}
      {pendingCreditTotal > 0 && (
        <Link href="/credits" className="block">
          <div className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 flex items-center gap-3 hover:bg-blue-100 transition-colors">
            <BookOpen size={16} className="text-blue-500 shrink-0" />
            <div className="flex-1">
              <span className="text-xs font-black text-blue-700">
                ကြွေး ကောက်ရဦးမည် — {(openCredits || []).length} ဦး — {pendingCreditTotal.toLocaleString()} MMK
              </span>
            </div>
            <ChevronRight size={14} className="text-blue-400 shrink-0" />
          </div>
        </Link>
      )}

      {/* Expiry Alerts */}
      {expiryAlerts.length > 0 && (
        <div className="rounded-2xl border border-red-200 overflow-hidden" style={{ background: 'var(--card)' }}>
          <div className="flex items-center gap-2 px-4 py-3 bg-red-50 border-b border-red-100">
            <CalendarX size={15} className="text-red-500 shrink-0" />
            <span className="text-xs font-black text-red-700 uppercase tracking-widest">သက်တမ်းကုန်တော့မည် ({expiryAlerts.length} မျိုး)</span>
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
            {expiryAlerts.slice(0, 5).map(p => {
              const days = differenceInDays(new Date(p.expiryDate!), new Date());
              const expired = days < 0;
              return (
                <div key={p.id} className="flex items-center justify-between px-4 py-2.5">
                  <div>
                    <span className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{p.name}</span>
                    <span className="text-[9px] font-mono ml-2" style={{ color: 'var(--ink-light)' }}>stock: {formatQty(p.stock)}</span>
                  </div>
                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${expired ? 'bg-red-100 text-red-700' : days <= 7 ? 'bg-red-50 text-red-600' : days <= 14 ? 'bg-orange-50 text-orange-600' : 'bg-amber-50 text-amber-600'}`}>
                    {expired ? `${Math.abs(days)}ရက် ကျော်ပြီ` : days === 0 ? 'ယနေ့ ကုန်မည်' : `${days}ရက် ကျန်`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Dead Stock */}
      {deadStock.d60.length > 0 && (
        <div className="rounded-2xl border overflow-hidden" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
          <div className="flex items-center gap-2 px-4 py-3 border-b" style={{ background: 'var(--card2)', borderColor: 'var(--line)' }}>
            <Clock size={15} style={{ color: 'var(--gold)' }} className="shrink-0" />
            <span className="text-xs font-black uppercase tracking-widest" style={{ color: 'var(--gold)' }}>Dead Stock — မရောင်းရသေးသော ပစ္စည်းများ</span>
          </div>
          <div className="grid grid-cols-3 divide-x" style={{ borderColor: 'var(--line)' }}>
            {[
              { label: '60+ ရက်', count: deadStock.d60.length, items: deadStock.d60, color: 'text-amber-600', bg: 'bg-amber-50' },
              { label: '120+ ရက်', count: deadStock.d120.length, items: deadStock.d120, color: 'text-orange-600', bg: 'bg-orange-50' },
              { label: '240+ ရက်', count: deadStock.d240.length, items: deadStock.d240, color: 'text-red-600', bg: 'bg-red-50' },
            ].map(tier => (
              <div key={tier.label} className="p-4">
                <div className={`text-[9px] font-black uppercase tracking-widest mb-1 ${tier.color}`}>{tier.label}</div>
                <div className={`font-mono font-black text-2xl mb-2 ${tier.color}`}>{tier.count}</div>
                <div className="space-y-0.5">
                  {tier.items.slice(0, 3).map(p => (
                    <div key={p.id} className="text-[9px] font-bold truncate" style={{ color: 'var(--ink2)' }}>{p.name}</div>
                  ))}
                  {tier.items.length > 3 && (
                    <div className="text-[8px] font-bold" style={{ color: 'var(--ink-light)' }}>+{tier.items.length - 3} မျိုး</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map(stat => (
          <Link key={stat.name} href={stat.href}>
            <div className="bg-white p-4 md:p-6 rounded-2xl md:rounded-3xl border border-[#2C2420]/10 shadow-sm hover:border-[#8B6B4F]/40 transition-all group cursor-pointer">
              <div className="flex items-center justify-between mb-4">
                <div className="p-2.5 rounded-xl transition-colors group-hover:scale-110 duration-200"
                  style={{ backgroundColor: `${stat.color}15`, color: stat.color }}>
                  <stat.icon size={18} />
                </div>
                <div className={`flex items-center gap-0.5 text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-full ${
                  stat.trendUp ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                }`}>
                  {stat.trendUp ? <ArrowUpRight size={10} /> : <ArrowDownRight size={10} />}
                  {stat.trend}
                </div>
              </div>
              <div className="text-[9px] uppercase font-black tracking-widest opacity-40 mb-1" style={{ color: stat.color }}>
                {stat.name}
              </div>
              <div className="font-display italic text-2xl md:text-3xl" style={{ color: 'var(--ink)' }}>
                {stat.value}
              </div>
              {stat.unit && <div className="text-[9px] opacity-30 font-black mt-0.5">{stat.unit}</div>}
            </div>
          </Link>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white p-5 rounded-2xl md:rounded-3xl border border-[#2C2420]/10 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-display italic text-xl" style={{ color: 'var(--ink)' }}>ရောင်းအား (၇ ရက်)</h3>
            <div className="text-[9px] font-black uppercase tracking-widest opacity-30">MMK</div>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={last7Days}>
                <defs>
                  <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8B6B4F" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#8B6B4F" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(44,36,32,0.05)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fontWeight: 900, opacity: 0.4 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fontWeight: 900, opacity: 0.4 }}
                  tickFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#2C2420', border: 'none', borderRadius: '12px', color: '#FDFCF8', fontSize: 11 }}
                  formatter={(v) => [`${Number(v).toLocaleString()} MMK`, 'ရောင်းငွေ']} />
                <Area type="monotone" dataKey="sales" stroke="#8B6B4F" strokeWidth={2.5} fillOpacity={1} fill="url(#colorSales)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl md:rounded-3xl border border-[#2C2420]/10 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-display italic text-xl" style={{ color: 'var(--ink)' }}>ကြိမ်ရေ (၇ ရက်)</h3>
            <div className="text-[9px] font-black uppercase tracking-widest opacity-30">ကြိမ်</div>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last7Days}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(44,36,32,0.05)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fontWeight: 900, opacity: 0.4 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fontWeight: 900, opacity: 0.4 }} />
                <Tooltip contentStyle={{ backgroundColor: '#2C2420', border: 'none', borderRadius: '12px', color: '#FDFCF8', fontSize: 11 }} />
                <Bar dataKey="count" fill="#2C2420" radius={[4, 4, 0, 0]}>
                  {last7Days.map((_, i) => (
                    <Cell key={i} fill={i === 6 ? '#8B6B4F' : '#2C2420'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Stock Alert Panel */}
      {totalAlerts > 0 && (
        <div className="bg-white rounded-2xl md:rounded-3xl border border-[#2C2420]/10 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#2C2420]/5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package size={16} className="text-[#8B6B4F]" />
              <h3 className="font-display italic text-lg" style={{ color: 'var(--ink)' }}>
                Stock သတိ
                <span className="ml-2 inline-flex items-center justify-center w-5 h-5 rounded-full bg-red-500 text-white text-[9px] font-black">{totalAlerts}</span>
              </h3>
            </div>
            <Link href="/inventory" className="text-[9px] font-black uppercase tracking-widest opacity-40 hover:opacity-100 flex items-center gap-1">
              အားလုံးကြည့် <ChevronRight size={12} />
            </Link>
          </div>
          <div className="divide-y divide-[#2C2420]/5 max-h-60 overflow-y-auto">
            {[...stockAlerts.outOfStock, ...stockAlerts.critical, ...stockAlerts.low].slice(0, 10).map(product => (
              <div key={product.id} className="px-5 py-3 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${
                    product.stock === 0 ? 'bg-red-500' :
                    product.stock <= CRITICAL_STOCK_THRESHOLD ? 'bg-orange-500' : 'bg-amber-400'
                  }`} />
                  <span className="text-sm font-bold truncate max-w-[180px]" style={{ color: 'var(--ink)' }}>{product.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`font-mono font-black text-sm ${
                    product.stock === 0 ? 'text-red-600' :
                    product.stock <= CRITICAL_STOCK_THRESHOLD ? 'text-orange-500' : 'text-amber-500'
                  }`}>
                    {product.stock === 0 ? 'ကုန်ဆုံး' : `${formatQty(product.stock)} ခုကျန်`}
                  </span>
                  <span className="text-[8px] opacity-30 font-black uppercase">{product.category}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Sales */}
      <div className="bg-white rounded-2xl md:rounded-3xl border border-[#2C2420]/10 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2C2420]/5 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <History size={16} className="text-[#8B6B4F]" />
            <h3 className="font-display italic text-lg" style={{ color: 'var(--ink)' }}>လတ်တလော</h3>
          </div>
          <Link href="/vouchers" className="text-[9px] font-black uppercase tracking-widest opacity-40 hover:opacity-100 flex items-center gap-1 transition-opacity">
            အားလုံးကြည့် <ChevronRight size={12} />
          </Link>
        </div>
        <div className="divide-y divide-[#2C2420]/5">
          {(recentSales || []).filter(s => !(s as { isReturn?: boolean }).isReturn).slice(0, 6).map(sale => (
            <div key={sale.id} className="px-5 py-3 flex items-center justify-between hover:bg-[#2C2420]/2 transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#2C2420]/5 flex items-center justify-center shrink-0">
                  <ShoppingBag size={14} className="opacity-40" />
                </div>
                <div>
                  <div className="text-xs font-black" style={{ color: 'var(--ink)' }}>#{sale.id?.toString().slice(-6)}</div>
                  <div className="text-[9px] opacity-40 font-black">{format(sale.createdAt, 'HH:mm')} · {sale.createdBy}</div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono font-black text-sm text-[#8B6B4F]">{sale.total.toLocaleString()} MMK</div>
                <div className="text-[8px] uppercase font-black opacity-30">
                  {sale.paymentMethod === 'cash' ? 'ငွေသား' : sale.paymentMethod === 'kpay' ? 'KPay' : 'Card'}
                </div>
              </div>
            </div>
          ))}
          {(recentSales || []).length === 0 && (
            <div className="py-12 text-center opacity-20 italic font-display text-xl">ဒေတာ မရှိသေးပါ</div>
          )}
        </div>
      </div>
    </div>
  );
}