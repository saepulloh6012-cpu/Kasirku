// Calculations for the advanced reports.
import { lineTotal, subtotal } from './calc';
import type { Sale } from './types';

export interface ProductStat { id: string; name: string; unit?: string; qty: number; revenue: number; profit: number }

export function productStats(sales: Sale[]): ProductStat[] {
  const map = new Map<string, ProductStat>();
  for (const s of sales) for (const i of s.items || []) {
    const key = String(i.id), revenue = subtotal(i);
    const x = map.get(key) ?? { id: key, name: i.name, unit: i.unit, qty: 0, revenue: 0, profit: 0 };
    x.qty += Number(i.qty || 0); x.revenue += revenue;
    x.profit += revenue - lineTotal(Number(i.costSnapshot ?? i.cost ?? 0), Number(i.qty || 0));
    map.set(key, x);
  }
  return [...map.values()];
}

/** Money received on one day, per payment method: sales paid at the till plus receivable payments. */
export function takings(sales: Sale[], day: string, cashier: string | null) {
  const onDay = (d: string) => new Date(d).toDateString() === day;
  const byMethod = new Map<string, number>();
  const add = (method: string, n: number) => { if (n > 0) byMethod.set(method, (byMethod.get(method) ?? 0) + n); };
  let count = 0;
  for (const s of sales) {
    if (onDay(s.date) && (!cashier || s.cashier === cashier)) {
      count++;
      // A down payment on credit has no method of its own; it is taken as cash.
      const method = !s.method || s.method === 'Belum dibayar' ? 'Tunai' : s.method;
      add(method, Math.min(Number(s.total || 0), Number(s.paid || 0)));
    }
    for (const p of s.payments || []) if (onDay(p.date) && (!cashier || p.by === cashier)) add(p.method || 'Tunai', Number(p.amount || 0));
  }
  return { count, byMethod: [...byMethod], total: [...byMethod.values()].reduce((a, b) => a + b, 0), cash: byMethod.get('Tunai') ?? 0 };
}
