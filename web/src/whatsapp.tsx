// Struk dan pengingat tagihan lewat WhatsApp (wa.me): tanpa printer dan tanpa biaya layanan.
import { useState } from 'react';
import { Field } from './components/common';
import { money, outstanding, qtyText, subtotal } from './calc';
import { cashierName, storeName } from './store';
import { closeModal, openModal, render, toast } from './ui';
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

export interface Contact { name: string; phone: string }
export const customerKey = (name: string) => name.trim().toLocaleLowerCase('id-ID');
// Dipisah per akun bila memakai server, agar akun lain di browser ini tidak melihat nomor pelanggan.
export const contactsKey = () => { const t = (window as any).KASIR_TENANT; return t ? `pos_wa_${t}` : 'pos_wa'; };

export function contacts(): Record<string, Contact> {
  try {
    const raw = JSON.parse(localStorage.getItem(contactsKey()) || '{}') || {};
    return Object.fromEntries(Object.entries(raw).map(([k, v]: [string, any]) =>
      [k, typeof v === 'string' ? { name: k, phone: v } : { name: String(v?.name || k), phone: String(v?.phone || '') }]));
  } catch { return {}; }
}
export function saveContacts(all: Record<string, Contact>) {
  try { localStorage.setItem(contactsKey(), JSON.stringify(all)); return true; }
  catch { toast('Penyimpanan penuh. Nomor belum tersimpan.'); return false; }
}

function ContactForm({ name: fixed }: { name?: string }) {
  const [name, setName] = useState(fixed || '');
  const [phone, setPhone] = useState(() => (fixed && contacts()[customerKey(fixed)]?.phone) || '');
  function save() {
    const key = customerKey(name), all = contacts();
    if (!key) return toast('Nama pelanggan wajib diisi');
    if (waNumber(phone) === null || (!fixed && !phone.trim())) return toast('Nomor WhatsApp tidak valid');
    if (phone.trim()) all[key] = { name: name.trim(), phone: phone.trim() };
    else delete all[key];
    if (!saveContacts(all)) return;
    closeModal(); render(); toast('Data pelanggan tersimpan');
  }
  return <>
    <Field label="Nama pelanggan"><input id="contactName" maxLength={80} autoComplete="off" readOnly={!!fixed} value={name} onChange={e => setName(e.target.value)} /></Field>
    <Field label="Nomor WhatsApp"><input id="contactPhone" type="tel" inputMode="tel" placeholder="0812 3456 7890" value={phone} onChange={e => setPhone(e.target.value)} /></Field>
    <button className="primary" style={{ width: '100%' }} onClick={save}>Simpan pelanggan</button>
  </>;
}
export const editContact = (name?: string) => openModal(name ? 'Nomor WhatsApp' : 'Tambah pelanggan', <ContactForm name={name} />);

/** Nomor diambil dari data pelanggan; bila belum ada, kontak dipilih di WhatsApp. */
export function WhatsAppSend({ s, reminder = false }: { s: Sale; reminder?: boolean }) {
  function send() {
    const n = waNumber(contacts()[customerKey(s.customer || '')]?.phone || '') || '';
    window.open(`https://wa.me/${n}?text=${encodeURIComponent(waText(s, reminder))}`, '_blank', 'noopener');
  }
  return <div data-new className="wa-send">
    <button type="button" id="waSend" onClick={send}>{reminder ? 'Tagih lewat WhatsApp' : 'Kirim struk lewat WhatsApp'}</button>
  </div>;
}
