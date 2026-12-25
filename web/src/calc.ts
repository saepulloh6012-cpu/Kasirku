// Pure business calculations, ported unchanged from the original application.
import type { CartLine, Id, Period, Sale } from './types';

export const money = (n: unknown) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
    .format(Number.isFinite(Number(n)) ? Number(n) : 0);

export const sameId = (a: Id, b: Id) => String(a) === String(b);
export const totalOf = (lines: CartLine[]) => lines.reduce((s, x) => s + x.price * x.qty, 0);
export const qtyOf = (lines: CartLine[]) => lines.reduce((s, x) => s + x.qty, 0);

export const saleCost = (s: Sale) =>
  (s.items || []).reduce((n, i) => n + Number(i.costSnapshot ?? i.cost ?? 0) * Math.max(0, Number(i.qty || 0)), 0);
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
