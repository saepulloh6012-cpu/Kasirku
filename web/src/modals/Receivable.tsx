import { useState } from 'react';
import { money, outstanding, sameId } from '../calc';
import { state } from '../store';
import { closeModal, openModal, show, toast } from '../ui';
import { persist } from '../actions';
import { cashierLogin } from '../role';
import { Field } from '../components/common';
import { WhatsAppSend } from '../whatsapp';
import type { Sale } from '../types';

export function collectReceivable(id: string) {
  const s = state.sales.find(x => sameId(x.id, id));
  if (s) openModal('Terima pembayaran piutang', <Receivable s={s} />);
}

function Receivable({ s }: { s: Sale }) {
  const due = outstanding(s);
  const [amountText, setAmount] = useState(String(due));
  const [method, setMethod] = useState('Tunai');
  function save() {
    // A sync may have replaced the sales list since this form opened.
    const sale = state.sales.find(x => sameId(x.id, s.id));
    if (!sale) return toast('Transaksi tidak ditemukan');
    const amount = Number(amountText), owed = outstanding(sale);
    if (!(amount > 0) || amount > owed) return toast('Jumlah pembayaran tidak valid');
    sale.payments = sale.payments || [];
    sale.payments.push({ amount, date: new Date().toISOString(), method, ...(cashierLogin() ? { by: cashierLogin()! } : {}) });
    sale.status = outstanding(sale) <= 0 ? 'Lunas' : 'Belum lunas';
    if (!persist()) { sale.payments.pop(); sale.status = outstanding(sale) <= 0 ? 'Lunas' : 'Belum lunas'; return; }
    closeModal(); show('receivables'); toast('Pembayaran piutang tersimpan');
  }
  return <>
    <p style={{ fontSize: 12, color: 'var(--muted)' }}>{s.customer || 'Pelanggan'} · {s.id}</p>
    <div className="totalbox"><div className="totalrow"><span>Sisa tagihan</span><strong>{money(due)}</strong></div></div>
    <Field label="Jumlah dibayar"><input id="collectAmount" type="number" min={1} max={due} inputMode="numeric" value={amountText} onChange={e => setAmount(e.target.value)} /></Field>
    <Field label="Metode pembayaran"><select id="collectMethod" value={method} onChange={e => setMethod(e.target.value)}>
      {['Tunai', 'QRIS', 'Transfer bank', 'Kartu debit'].map(m => <option key={m}>{m}</option>)}</select></Field>
    <button className="primary" style={{ width: '100%' }} onClick={save}>Simpan pembayaran</button>
    <WhatsAppSend s={s} reminder />
  </>;
}
