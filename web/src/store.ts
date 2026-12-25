// Application state and persistence. Keys, shapes and write order match the original app,
// so existing data, backups and server sync keep working.
import type { CartLine, Draft, PageKey, Period, Product, Purchase, Sale } from './types';
import { sameId } from './calc';
import { cashierLogin } from './role';

const safeParse = <T,>(value: string | null, fallback: T): T => {
  try { return (JSON.parse(value as string) as T) ?? fallback; } catch { return fallback; }
};

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const baseDemo = (): Product[] => ([
  [1, 'Air Mineral 600ml', 'AM-600', 4000, 2500, 48, 'Minuman', '💧'],
  [2, 'Kopi Susu Botol', 'KSB-01', 12000, 7500, 16, 'Minuman', '☕'],
  [3, 'Roti Cokelat', 'RC-02', 8000, 4500, 22, 'Makanan', '🥐'],
  [4, 'Mi Instan Goreng', 'MIG-01', 3500, 2600, 60, 'Makanan', '🍜'],
  [5, 'Sabun Mandi', 'SM-90', 5500, 3800, 7, 'Rumah Tangga', '🧼'],
  [6, 'Tisu Wajah', 'TW-01', 9000, 6000, 12, 'Rumah Tangga', '🧻'],
  [7, 'Teh Melati', 'TM-01', 5000, 3000, 31, 'Minuman', '🍵'],
  [8, 'Keripik Kentang', 'KK-01', 11000, 7000, 0, 'Makanan', '🥔'],
] as const).map(([id, name, sku, price, cost, stock, cat, icon]) => ({ id, name, sku, price, cost, stock, cat, icon }));
/** Samples for selling by weight and for products without stock tracking. */
export const demoProducts = (): Product[] => [...baseDemo(),
  { id: 9, name: 'Gula Pasir', sku: 'GP-KG', price: 18000, cost: 15000, stock: 25, cat: 'Makanan', unit: 'kg' },
  { id: 10, name: 'Beras Premium', sku: 'BR-KG', price: 16000, cost: 13500, stock: 50, cat: 'Makanan', unit: 'kg' },
  { id: 11, name: 'Es Teh Manis', sku: 'ETM-01', price: 5000, cost: 2000, stock: 0, cat: 'Minuman', unlimited: true },
  { id: 12, name: 'Jasa Bungkus Kado', sku: 'JBK-01', price: 7000, cost: 1000, stock: 0, cat: 'Lainnya', unlimited: true },
];
const demoSales = (): Sale[] => [
  { id: 'TRX-001', date: ago(3600000), items: [{ id: 1, name: 'Air Mineral 600ml', qty: 2, price: 4000 }], total: 8000, paid: 10000, method: 'Tunai', status: 'Selesai' },
  { id: 'TRX-002', date: ago(86400000), items: [{ id: 2, name: 'Kopi Susu Botol', qty: 1, price: 12000 }, { id: 3, name: 'Roti Cokelat', qty: 2, price: 8000 }], total: 28000, paid: 28000, method: 'QRIS', status: 'Selesai' },
];

interface Stored { products?: Product[]; sales?: Sale[]; purchaseHistory?: Purchase[] }

function load() {
  let stored = safeParse<Stored | string>(localStorage.getItem('pos_state'), '');
  const st: Stored | null = stored && typeof stored === 'object' ? stored : null;
  const products = st?.products || safeParse<Product[] | null>(localStorage.getItem('pos_products'), null) || demoProducts();
  let sales = st?.sales || safeParse<Sale[] | null>(localStorage.getItem('pos_sales'), null) || demoSales();
  const list = (key: string): Draft[] => {
    const v = safeParse<unknown>(localStorage.getItem(key), []);
    return Array.isArray(v) ? v : [];
  };
  // Legacy migration: estimate HPP for old rows from the current product cost.
  sales = sales.map(s => ({ ...s, items: (s.items || []).map(i => i.costSnapshot == null && i.cost == null
    ? { ...i, costSnapshot: Number(products.find(p => sameId(p.id, i.id))?.cost || 0), costEstimated: true } : i) }));
  return {
    products, sales,
    purchaseHistory: Array.isArray(st?.purchaseHistory) ? st!.purchaseHistory! : [] as Purchase[],
    cartDrafts: list('pos_cart_drafts'), deletedDrafts: list('pos_deleted_drafts'),
  };
}

export const state = {
  ...load(),
  cart: [] as CartLine[],
  cartDraftId: null as string | null,
  category: 'Semua',
  search: '',
  reportPeriod: '7 hari' as Period,
  historyQuery: '',
  /** Drives the title and bottom navigation. */
  page: 'home' as PageKey,
};

const writeState = () => {
  const { products, sales, purchaseHistory } = state;
  localStorage.setItem('pos_state', JSON.stringify({ products, sales, purchaseHistory, updatedAt: new Date().toISOString() }));
};
try { writeState(); } catch { /* storage unavailable: stay usable in memory */ }

export function persistDrafts() {
  try {
    localStorage.setItem('pos_cart_drafts', JSON.stringify(state.cartDrafts));
    localStorage.setItem('pos_deleted_drafts', JSON.stringify(state.deletedDrafts));
    return true;
  } catch { return false; }
}

export const storeName = () => localStorage.getItem('pos_store') || 'Toko Sejahtera';
export const cashierName = () => cashierLogin() || localStorage.getItem('pos_cashier') || 'Admin';
export const findProduct = (id: CartLine['id']) => state.products.find(p => sameId(p.id, id));

export { writeState };

let indexed: Product[] | null = null, searchIndex = new Map<Product['id'], string>();
export const invalidateSearch = () => { indexed = null; };
const fold = (s: string) => s.normalize('NFKC').toLocaleLowerCase('id-ID');
export function findProducts(term: string) {
  if (indexed !== state.products) {
    searchIndex = new Map(state.products.map(p => [p.id, fold(`${p.name || ''} ${p.sku || ''} ${p.barcode || ''} ${p.brand || ''} ${p.rack || ''} ${p.id}`)]));
    indexed = state.products;
  }
  const q = fold(String(term || '').trim()), cat = state.category;
  return state.products.filter(p => (cat === 'Semua' || p.cat === cat) && (!q || (searchIndex.get(p.id) || '').includes(q)));
}

export const categoryList = (extra?: string) =>
  [...new Set(['Makanan', 'Minuman', 'Rumah Tangga', 'Lainnya', ...state.products.map(p => p.cat), extra].filter(Boolean))] as string[];
