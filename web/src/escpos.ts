// Direct printing on Android: the receipt goes as ESC/POS to the RawBT app, which drives the Bluetooth printer.
import { money, lineTotal, outstanding, qtyText } from './calc';
import { paperWidth } from './print';
import { cashierName, storeName } from './store';
import type { Sale } from './types';

export const isAndroid = () => /Android/i.test(navigator.userAgent);

// Printers get plain ASCII, so typed text can never smuggle in printer commands.
const clean = (s: unknown) => String(s ?? '').replace(/\u00a0/g, ' ').replace(/×/g, 'x').replace(/[^\x20-\x7e]/g, '?');

export function escposData(s: Sale) {
  const width = paperWidth() === '80' ? 48 : 32;
  const wrap = (t: string) => t.match(new RegExp(`.{1,${width}}`, 'g')) ?? [''];
  const out: string[] = [];
  const add = (t: unknown) => out.push(...wrap(clean(t)));
  const row = (left: string, right: string) => {
    const l = clean(left), r = clean(right), gap = width - l.length - r.length;
    if (gap > 0) out.push(l + ' '.repeat(gap) + r);
    else out.push(...wrap(l), r.padStart(width));
  };
  const rule = () => out.push('-'.repeat(width));
  const center = '\x1ba\x01', left = '\x1ba\x00';

  add(storeName()); add(cashierName()); add(new Date(s.date).toLocaleString('id-ID')); add(s.id);
  const head = out.splice(0).join('\n');
  rule();
  for (const i of s.items) row(`${i.name} x ${qtyText(i.qty, i.unit)}`, money(lineTotal(i.price, i.qty)));
  rule();
  row('Total', money(s.total));
  row(s.method || '', money(s.paid));
  if ((s.change ?? 0) > 0) { row('Uang diterima', money(s.cashTendered)); row('Kembalian', money(s.change)); }
  else if (s.paid < s.total) row('Sisa piutang', money(outstanding(s)));
  rule();

  const data = `\x1b@${center}${head}\n${left}${out.join('\n')}\n${center}Terima kasih telah berbelanja\n\n\n\n`;
  return data;
}

export const rawbtUrl = (s: Sale) =>
  `intent:base64,${btoa(escposData(s))}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
