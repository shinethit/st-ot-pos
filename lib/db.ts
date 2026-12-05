import Dexie, { type Table } from 'dexie';

export interface Product {
  id?: string;
  name: string;
  sku?: string;            // Stock Keeping Unit — ကိုယ်ပိုင် ကုဒ်
  barcode: string;
  price: number;
  cost: number;
  lastPurchasePrice: number;
  stock: number;
  unit: string;
  category: string;
  markupPct?: number;        // per-product markup override (e.g. 30 = 30%)
  expiryDate?: number;       // unix timestamp of expiry
  imageBase64?: string;      // product photo
  isService?: boolean;
  reorderPoint?: number;     // alert when stock <= this
  barcodeEnabled?: boolean;
  // Batch/Package fields
  batchEnabled?: boolean;      // ပစ္စည်းကို Batch ဖြင့် ရောင်းနိုင်သလား
  batchSize?: number;          // 1 Batch = batchSize pcs (e.g. 12 for dozen)
  batchUnit?: string;          // Batch unit name (e.g. 'Dozen', 'Box', 'Pack')
  batchPrice?: number;         // Batch ရောင်းဈေး (optional, auto-calc if not set)
  updatedAt: number;
}


export interface PriceLog {
  id?: number;
  productId: string;
  productName: string;
  oldPrice: number;
  newPrice: number;
  changedBy: string;
  saleId?: string;
  createdAt: number;
}

export interface Supplier {
  id?: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  balance: number;           // positive = we owe them
  createdAt: number;
  updatedAt: number;
}

export interface PurchaseOrder {
  id?: string;
  supplierId?: string;
  supplierName: string;
  items: PurchaseItem[];
  totalCost: number;
  paid: number;              // amount paid
  status: 'draft' | 'received' | 'partial';
  notes?: string;
  createdBy: string;
  createdAt: number;
  receivedAt?: number;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  qty: number;
  costPerUnit: number;
}

export interface CashSession {
  id?: number;
  openedBy: string;
  openedAt: number;
  openingCash: number;
  closedAt?: number;
  closingCash?: number;
  closedBy?: string;
  expectedCash?: number;
  notes?: string;
}

export interface Asset {
  id?: string;
  name: string;
  category: 'tool' | 'furniture' | 'equipment' | 'vehicle' | 'other';
  serialNo?: string;
  purchaseDate: number;       // unix timestamp
  purchasePrice: number;
  supplier?: string;
  location?: string;          // ဘယ်နေရာမှာ ရှိသလဲ
  condition: 'good' | 'fair' | 'poor' | 'retired';
  depreciationYears?: number; // useful life in years (for straight-line)
  warrantyExpiry?: number;    // unix timestamp
  notes?: string;
  imageBase64?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AssetRepair {
  id?: number;
  assetId: string;
  date: number;
  cost: number;
  description: string;
  repairedBy?: string;
  createdAt: number;
}

export interface Customer {
  id?: string;
  customerId: string;
  name: string;
  phone: string;
  points: number;
  totalSpent: number;
  createdAt: number;
}

export interface Sale {
  id?: string;
  items: SaleItem[];
  total: number;
  subtotal: number;
  discountAmount: number;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  taxAmount?: number;
  customerId?: string;
  pointsEarned: number;
  pointsRedeemed: number;
  returnedItems?: Record<string, number>;
  paymentMethod: 'cash' | 'kpay' | 'card';
  kpayPhone?: string;          // KPay ဖုန်းနံပါတ်
  createdAt: number;
  synced: number;
  createdBy: string;
}

export interface SaleItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  discountAmount: number;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  isGift?: boolean;        // true = gift / FOC item (free, stock still deducted)
  isBatch?: boolean;       // true = selling by batch/package
  batchSize?: number;      // how many pcs per batch
  batchUnit?: string;      // e.g. 'Dozen'
}

export interface InventoryVoucher {
  id?: string;
  voucherNo: string;
  items: VoucherItem[];
  totalCost: number;
  supplier?: string;
  supplierPhone?: string;
  supplierNote?: string;
  photoBase64?: string;
  createdAt: number;
  synced: number;
}

export interface VoucherItem {
  productId: string;
  name: string;
  quantity: number;
  purchasePrice: number;
  unit: string;
}

export interface User {
  id?: string;
  username: string;
  pin: string;
  role: 'admin' | 'cashier' | 'manager';
  permissions: string[];
  createdAt: number;
}

export interface SyncLog {
  id?: number;
  lastSync: number;
  status: 'success' | 'error';
  message?: string;
}

export interface Expense {
  id?: string;
  description: string;
  amount: number;
  category: string;
  date: number;
  createdAt: number;
}

export interface AuthSession {
  id?: number;
  userId: string;
  username: string;
  role: 'admin' | 'cashier' | 'manager';
  loginAt: number;
}

// အကြွေး (Credit)
export interface Credit {
  id?: string;
  customerId?: string;       // linked customer (optional)
  customerName: string;      // ဝယ်သူအမည် / ပေးသွင်းသူအမည်
  customerPhone: string;
  creditType: 'sale' | 'purchase'; // sale=အကြွေးရောင်း, purchase=အကြွေးဝယ်
  supplierName?: string;     // purchase credit only
  items: SaleItem[];         // ဘာတွေ အကြွေးယူသလဲ
  total: number;             // စုစုပေါင်း အကြွေးပမာဏ
  paidAmount: number;        // ပြန်ပေးပြီးသော ပမာဏ
  status: 'open' | 'partial' | 'paid';
  dueDate?: number;          // ရေးမင်းနေ့ (optional)
  createdAt: number;
  createdBy: string;
  synced: number;
}

export interface CreditPayment {
  id?: string;
  creditId: string;
  amount: number;
  note?: string;
  createdAt: number;
  createdBy: string;
}

// App Settings (Shop + KPay + Printer + Sync)
export interface AppSettings {
  id?: number;
  // Shop identity
  shopId: string;            // unique e.g. "SHOP001" — used in sync payload
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  shopLogo: string;          // base64 image
  // KPay
  kpayPhone: string;
  kpayName: string;
  kpayQrImage: string;       // base64 QR image
  // Printer
  paperSize: '80mm' | '58mm' | 'a5';
  showPrintPreview: boolean;
  receiptFooter: string;     // custom footer text e.g. "ကျေးဇူးတင်ပါသည်"
  // Sync
  syncUrl: string;           // GAS Web App URL (replaces env var)
  // Business rules
  pointsPerAmount: number;   // e.g. 1 point per 1000 MMK
  // Pricing
  globalMarkupPct: number;
  taxPct: number;
  taxEnabled: boolean;
  barcodeEnabled: boolean;   // show/require barcode in inventory
}

export class PosDatabase extends Dexie {
  products!: Table<Product>;
  sales!: Table<Sale>;
  customers!: Table<Customer>;
  vouchers!: Table<InventoryVoucher>;
  users!: Table<User>;
  syncLogs!: Table<SyncLog>;
  expenses!: Table<Expense>;
  authSessions!: Table<AuthSession>;
  credits!: Table<Credit>;
  creditPayments!: Table<CreditPayment>;
  settings!: Table<AppSettings>;
  priceLogs!: Table<PriceLog>;
  suppliers!: Table<Supplier>;
  purchaseOrders!: Table<PurchaseOrder>;
  cashSessions!: Table<CashSession>;
  assets!: Table<Asset>;
  assetRepairs!: Table<AssetRepair>;

  constructor() {
    super('OldTownPOS');

    this.version(3).stores({
      products: '++id, barcode, name, category, updatedAt',
      sales: '++id, createdAt, synced, customerId',
      customers: '++id, customerId, phone, name',
      vouchers: '++id, voucherNo, createdAt',
      users: '++id, username, role',
      syncLogs: '++id, lastSync',
      expenses: '++id, category, date, createdAt',
    });

    this.version(4).stores({
      products: '++id, barcode, name, category, updatedAt',
      sales: '++id, createdAt, synced, customerId',
      customers: '++id, customerId, phone, name',
      vouchers: '++id, voucherNo, createdAt',
      users: '++id, username, role',
      syncLogs: '++id, lastSync',
      expenses: '++id, category, date, createdAt',
      authSessions: '++id, userId, loginAt',
    }).upgrade(tx => {
      return tx.table('sales').toCollection().modify((sale: Sale) => {
        if (sale.pointsRedeemed === undefined) sale.pointsRedeemed = 0;
      });
    });

    // Version 5 — KPay, Credits, Settings
    this.version(5).stores({
      products: '++id, barcode, name, category, updatedAt',
      sales: '++id, createdAt, synced, customerId',
      customers: '++id, customerId, phone, name',
      vouchers: '++id, voucherNo, createdAt',
      users: '++id, username, role',
      syncLogs: '++id, lastSync',
      expenses: '++id, category, date, createdAt',
      authSessions: '++id, userId, loginAt',
      credits: '++id, customerId, status, createdAt',
      creditPayments: '++id, creditId, createdAt',
      settings: '++id',
    })

    this.version(6).stores({
      products: '++id, barcode, name, category, updatedAt',
      sales: '++id, createdAt, synced, customerId',
      customers: '++id, customerId, phone, name',
      vouchers: '++id, voucherNo, createdAt',
      users: '++id, username, role',
      syncLogs: '++id, lastSync',
      expenses: '++id, category, date, createdAt',
      authSessions: '++id, userId, loginAt, username',
      credits: '++id, customerId, status, createdAt',
      creditPayments: '++id, creditId, createdAt',
      settings: '++id',
      priceLogs: '++id, productId, createdAt',
    });

    this.version(7).stores({
      products: '++id, barcode, name, category, updatedAt',
      sales: '++id, createdAt, synced, customerId',
      customers: '++id, customerId, phone, name',
      vouchers: '++id, voucherNo, createdAt',
      users: '++id, username, role',
      syncLogs: '++id, lastSync',
      expenses: '++id, category, date, createdAt',
      authSessions: '++id, userId, loginAt, username',
      credits: '++id, customerId, status, createdAt',
      creditPayments: '++id, creditId, createdAt',
      settings: '++id',
      priceLogs: '++id, productId, createdAt',
      suppliers: '++id, name, createdAt',
      purchaseOrders: '++id, supplierId, status, createdAt',
      cashSessions: '++id, openedAt, closedAt',
    });

    this.version(8).stores({
      products: '++id, barcode, name, category, updatedAt',
      sales: '++id, createdAt, synced, customerId',
      customers: '++id, customerId, phone, name',
      vouchers: '++id, voucherNo, createdAt',
      users: '++id, username, role',
      syncLogs: '++id, lastSync',
      expenses: '++id, category, date, createdAt',
      authSessions: '++id, userId, loginAt, username',
      credits: '++id, customerId, status, createdAt',
      creditPayments: '++id, creditId, createdAt',
      settings: '++id',
      priceLogs: '++id, productId, createdAt',
      suppliers: '++id, name, createdAt',
      purchaseOrders: '++id, supplierId, status, createdAt',
      cashSessions: '++id, openedAt, closedAt',
      assets: '++id, category, condition, createdAt',
      assetRepairs: '++id, assetId, createdAt',
    });
  }
}

export const db = new PosDatabase();

// Auth helpers
export async function hashPin(pin: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pin));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function getActiveSession(): Promise<AuthSession | undefined> {
  return db.authSessions.orderBy('loginAt').last();
}

export async function login(username: string, pin: string): Promise<AuthSession | null> {
  const user = await db.users.where('username').equals(username).first();
  if (!user) return null;
  if (user.pin !== await hashPin(pin)) return null;
  await db.authSessions.clear();
  const id = await db.authSessions.add({ userId: user.id!, username: user.username, role: user.role, loginAt: Date.now() });
  return db.authSessions.get(id) as Promise<AuthSession>;
}

export async function logout() {
  await db.authSessions.clear();
}

export async function getSettings(): Promise<AppSettings> {
  const s = await db.settings.toCollection().first();
  return s ? { ...DEFAULT_SETTINGS, ...s } : { ...DEFAULT_SETTINGS };
}

export const DEFAULT_SETTINGS: AppSettings = {
  shopId: 'SHOP001',
  shopName: 'My Shop',
  shopAddress: '',
  shopPhone: '',
  shopLogo: '',
  kpayPhone: '',
  kpayName: '',
  kpayQrImage: '',
  paperSize: '80mm',
  showPrintPreview: true,
  receiptFooter: 'ကျေးဇူးတင်ပါသည်',
  syncUrl: process.env.NEXT_PUBLIC_SYNC_URL || '',
  pointsPerAmount: 1000,
  globalMarkupPct: 30,
  taxPct: 0,
  taxEnabled: false,
  barcodeEnabled: true,
};

export async function saveSettings(updates: Partial<AppSettings>): Promise<void> {
  const existing = await db.settings.toCollection().first();
  if (existing?.id) {
    await db.settings.update(existing.id, updates);
  } else {
    await db.settings.add({ ...DEFAULT_SETTINGS, ...updates });
  }
}