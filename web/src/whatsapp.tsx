// Struk dan pengingat tagihan lewat WhatsApp (wa.me): tanpa printer dan tanpa biaya layanan.
import { useState } from 'react';
import { money, outstanding, qtyText, subtotal } from './calc';
import { cashierName, storeName } from './store';
import { toast } from './ui';
import type { Sale } from './types';

const WIDTH = 28; // muat di layar HP tanpa terlipat
const clean = (s: unknown) => String(s ?? '').replace(/\u00a0/g, ' ').replace(/`/g, "'");

export function waText(s: Sale, reminder = false) {
  const rows: string[] = [];
  const row = (left: string, right: string) => {
    const l = clean(left), r = clean(right), gap = WIDTH - l.length - r.length;
    if (gap > 0) rows.push(l + ' '.repeat(gap) + r);
    else rows.push(l, r.padStart(WIDTH));
  };
  const rule = () => rows.push('-'.repeat(WIDTH));
  const due = outstanding(s);
  for (const i of s.items) { rows.push(clean(i.name)); row(`  x ${qtyText(i.qty, i.unit)}`, money(subtotal(i))); }
  rule();
  row('Total', money(s.total));
  if ((s.change ?? 0) > 0) { row('Uang diterima', money(s.cashTendered)); row('Kembalian', money(s.change)); }
  else row('Dibayar', money(s.total - due));
  if (due > 0) row('Sisa tagihan', money(due));

  return [
    `*${storeName()}*${reminder ? ' — Pengingat tagihan' : ''}`,
    reminder ? `Halo ${s.customer || 'Pelanggan'}, berikut rincian tagihan Anda.` : '',
    `${new Date(s.date).toLocaleString('id-ID')} · ${s.cashier || cashierName()}`,
    `No. ${s.id}`,
    '```', ...rows, '```',
    reminder ? 'Mohon dibayarkan bila sudah sempat. Terima kasih.' : 'Terima kasih telah berbelanja.',
  ].filter(Boolean).join('\n');
}

/** "0812-3456" → "62812…". Kosong = pilih kontak di WhatsApp. Null = tidak valid. */
export function waNumber(input: string) {
  if (!input.trim()) return '';
  let n = input.replace(/\D/g, '');
  if (n.startsWith('0')) n = '62' + n.slice(1);
  else if (n.startsWith('8')) n = '62' + n;
  return n.length >= 9 && n.length <= 15 ? n : null;
}

const saved = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem('pos_wa') || '{}'); } catch { return {}; } };

export function WhatsAppSend({ s, reminder = false }: { s: Sale; reminder?: boolean }) {
  const who = (s.customer || '').trim().toLowerCase();
  const [phone, setPhone] = useState(() => (who && saved()[who]) || '');
  function send() {
    const n = waNumber(phone);
    if (n === null) return toast('Nomor WhatsApp tidak valid');
    if (who && n) { try { localStorage.setItem('pos_wa', JSON.stringify({ ...saved(), [who]: phone.trim() })); } catch { /* penyimpanan penuh */ } }
    window.open(`https://wa.me/${n}?text=${encodeURIComponent(waText(s, reminder))}`, '_blank', 'noopener');
  }
  return <div data-new className="wa-send">
    <input id="waNumber" type="tel" inputMode="tel" autoComplete="off" aria-label="Nomor WhatsApp pelanggan"
      placeholder="Nomor WhatsApp (opsional)" value={phone} onChange={e => setPhone(e.target.value)} />
    <button type="button" id="waSend" onClick={send}>{reminder ? 'Tagih lewat WhatsApp' : 'Kirim struk lewat WhatsApp'}</button>
  </div>;
}
