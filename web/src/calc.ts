// Pure business calculations, ported unchanged from the original application.
import type { CartLine, Id, Level, Period, Sale } from './types';

export const money = (n: unknown) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
    .format(Number.isFinite(Number(n)) ? Number(n) : 0);

export const sameId = (a: Id, b: Id) => String(a) === String(b);
/** Weighed lines are rounded to whole rupiah; whole quantities are unchanged. */
export const lineTotal = (price: number, qty: number) => (Number.isInteger(qty) ? price * qty : Math.round(price * qty));
export const subtotal = (x: CartLine) => x.amount ?? lineTotal(x.price, x.qty);
export const totalOf = (lines: CartLine[]) => lines.reduce((s, x) => s + subtotal(x), 0);

/** Units sold in grocery wholesale; '' is pieces. */
export const UNITS = ['', 'kg', 'ons', 'gram', 'liter', 'ml', 'pack', 'bungkus', 'sachet', 'renteng', 'lusin', 'kodi', 'gross', 'rim',
  'dus', 'karton', 'bal', 'sak', 'karung', 'peti', 'krat', 'slop', 'ikat', 'butir', 'papan', 'botol', 'kaleng', 'galon', 'jerigen', 'meter', 'roll', 'lembar'];
/** 0,333 → tepat 1/3 (begitu juga 2/3, 1 1/3, …). */
export const third = (n: number) => { const t = Math.round(n * 3) / 3; return Math.abs(n - t) < 0.004 ? t : n; };
export const readQty = (s: string) => third(Number(s.replace(',', '.')));
/** Membuang sisa pembulatan stok setelah hitungan pecahan (¼ dan ⅓ = kelipatan 1/12). */
export const tidy = (n: number) => Math.round(n * 12) / 12;
/** Sold in quarters or thirds. */
export const isWeighed = (unit?: string) => unit === 'kg' || unit === 'liter';

/** Charges the largest levels first and the rest at the unit price. */
export function levelTotal(price: number, qty: number, levels: Level[] = []) {
  let rest = qty, total = 0;
  // The unit price is itself a level of one, so 1¾ kg is 1 kg + ½ + ¼.
  const all = levels.some(l => l.qty === 1) ? levels : [...levels, { name: '', qty: 1, price }];
  for (const l of [...all].sort((a, b) => b.qty - a.qty)) {
    if (!(l.qty > 0) || !(l.price >= 0)) continue;
    const n = Math.floor(rest / l.qty + 1e-9);
    total += n * l.price; rest -= n * l.qty;
  }
  return total + Math.round(price * rest);
}

/** "dus:40:105000|¼ kg:0.25:4000", used in the product CSV. */
export const levelsText = (levels: Level[] = []) => levels.map(l => `${l.name}:${l.qty}:${l.price}`).join('|');
export function parseLevels(text: string): Level[] | null {
  const out = text.split('|').filter(x => x.trim()).map(x => {
    const [name = '', qty, price] = x.split(':');
    return { name: name.trim(), qty: third(Number(qty)), price: Number(price) };
  });
  return out.every(l => l.name && l.qty > 0 && Number.isFinite(l.qty) && l.price > 0 && Number.isFinite(l.price)) ? out : null;
}
/** A weighed line counts as one item. */
export const qtyOf = (lines: CartLine[]) => lines.reduce((s, x) => s + (isWeighed(x.unit) ? 1 : x.qty), 0);

// Kg is sold in quarters, which are exact in binary, so stock never drifts.
/** Sellable quantity; unlimited products never run out. */
export const available = (p: { stock: number; unlimited?: boolean }) => (p.unlimited ? Infinity : Number(p.stock));

export const validQty = (n: number, unit?: string) => isWeighed(unit) ? Math.abs(n * 12 - Math.round(n * 12)) < 1e-6 : Number.isInteger(n);
export const qtyText = (n: number, unit?: string) => {
  const thirds = Math.round(n * 3), isThird = thirds % 3 !== 0 && Math.abs(n * 3 - thirds) < 1e-6;
  const text = isThird ? `${thirds > 3 ? Math.floor(thirds / 3) + ' ' : ''}${thirds % 3}/3` : Number.isInteger(n) ? String(n) : n.toLocaleString('id-ID');
  return text + (unit ? ' ' + unit : '');
};
/** Next quantity for the +/- buttons: whole steps, and 1/4, 1/2, 1 below one kilo. */
export function stepQty(n: number, delta: number, unit?: string) {
  if (!isWeighed(unit)) return n + delta;
  if (delta > 0) return n < 0.5 ? 0.5 : n < 1 ? 1 : n + 1;
  return n > 1 ? Math.max(1, n - 1) : n > 0.5 ? 0.5 : n > 0.25 ? 0.25 : 0;
}

export const saleCost = (s: Sale) =>
  (s.items || []).reduce((n, i) => n + lineTotal(Number(i.costSnapshot ?? i.cost ?? 0), Math.max(0, Number(i.qty || 0))), 0);
export const saleProfit = (s: Sale) => Number(s.total || 0) - saleCost(s);

export function collected(s: Sale) {
  const total = Math.max(0, Number(s.total || 0));
  const initial = Math.min(total, Math.max(0, Number(s.paid || 0)));
  const later = (s.payments || []).reduce((n, p) => n + Math.max(0, Number(p.amount || 0)), 0);
  return Math.min(total, initial + later);
}
export const outstanding = (s: Sale) => Math.max(0, Number(s.total || 0) - collected(s));

export function dateInRange(date: string, days: number | null) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();
  if (d.getTime() > now.getTime()) return false;
  if (!days) return true;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - Math.max(0, Number(days) - 1));
  return d >= start;
}

export function receivedInRange(s: Sale, days: number | null) {
  let n = 0;
  // Old records may store the cash handed over in `paid`; change is not income.
  if (dateInRange(s.date, days)) n += Math.min(Math.max(0, Number(s.total || 0)), Math.max(0, Number(s.paid || 0)));
  for (const p of s.payments || []) if (dateInRange(p.date, days)) n += Math.max(0, Number(p.amount || 0));
  return n;
}

export function reportChartData(filtered: Sale[], period: Period) {
  const now = new Date();
  interface Bucket { label: string; value: number; match: (d: Date) => boolean }
  const buckets: Bucket[] = [];
  if (period === '7 hari') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      const key = d.toDateString();
      buckets.push({ label: d.toLocaleDateString('id-ID', { weekday: 'short' }), value: 0, match: x => x.toDateString() === key });
    }
  } else if (period === '30 hari') {
    for (let i = 5; i >= 0; i--) {
      const end = new Date(now); end.setHours(23, 59, 59, 999); end.setDate(end.getDate() - i * 5);
      const begin = new Date(end); begin.setDate(begin.getDate() - 4); begin.setHours(0, 0, 0, 0);
      buckets.push({ label: `${begin.getDate()}-${end.getDate()}`, value: 0, match: x => x >= begin && x <= end });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({ label: d.toLocaleDateString('id-ID', { month: 'short' }), value: 0,
        match: x => x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() });
    }
  }
  for (const sale of filtered) {
    const date = new Date(sale.date), bucket = buckets.find(b => b.match(date));
    if (bucket) bucket.value += Number(sale.total || 0);
  }
  const max = Math.max(1, ...buckets.map(x => x.value));
  return buckets.map(({ label, value }) => ({ label, value, height: value ? Math.max(5, Math.round((value / max) * 100)) : 0 }));
}
