import { useRef, useState } from 'react';
import { available, money, qtyOf, tidy, totalOf, validQty } from '../calc';
import { findProduct, state } from '../store';
import { closeModal, openModal, render, toast } from '../ui';
import { persist } from '../actions';
import { cashierLogin } from '../role';
import { Field } from '../components/common';
import { receipt } from './Sale';
import { contacts } from '../whatsapp';
import type { Sale } from '../types';

export function checkout() {
  if (!state.cart.length) return;
  openModal('Pembayaran', <Checkout />);
}

function newTransactionId() {
  const uuid = window.crypto?.randomUUID ? window.crypto.randomUUID()
    : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  return 'TRX-' + uuid.toUpperCase();
}

function Checkout() {
  const sum = totalOf(state.cart);
  const [customer, setCustomer] = useState(state.cartDraftId ? state.cartDrafts.find(d => d.id === state.cartDraftId)?.customer || '' : '');
  const [type, setType] = useState('Lunas');
  const [method, setMethod] = useState('Tunai');
  const [paidText, setPaid] = useState(String(sum));
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

  const cash = type === 'Lunas' && method === 'Tunai';
  const typed = Math.max(0, Number(paidText || 0));
  const balance = cash ? Math.max(0, typed - sum) : Math.max(0, sum - typed);

  function changeType(next: string) {
    setType(next);
    if (next === 'Tempo') { setPaid('0'); setMethod('Belum dibayar'); }
    else { setPaid(String(sum)); if (method === 'Belum dibayar') setMethod('Tunai'); }
  }
  function changeMethod(next: string) {
    setMethod(next);
    if (next !== 'Tunai' && next !== 'Belum dibayar' && Number(paidText) > sum) setPaid(String(sum));
  }

  function finish() {
    if (busy.current) return;
    if (!state.cart.length) return toast('Keranjang kosong');
    const paid = Number(paidText || 0), name = customer.trim();
    if (!Number.isFinite(paid) || paid < 0) return toast('Jumlah pembayaran tidak valid');
    if (type === 'Lunas' && method === 'Belum dibayar') return toast('Pilih metode pembayaran yang benar atau ubah status menjadi piutang');
    if (type === 'Lunas' && paid < sum) return toast('Pembayaran belum mencukupi. Pilih status piutang jika belum lunas.');
    if (type === 'Tempo' && !name) return toast('Nama pelanggan wajib untuk pencatatan piutang');
    if (type === 'Tempo' && paid > sum) return toast('Pembayaran awal tidak boleh melebihi total tagihan');
    if (!cash && paid > sum) return toast('Pembayaran non-tunai tidak boleh melebihi total tagihan');
    for (const x of state.cart) {
      const p = findProduct(x.id);
      if (!p || !validQty(x.qty, x.unit) || x.qty <= 0 || available(p) < x.qty) return toast('Stok berubah. Periksa kembali keranjang.');
    }
    busy.current = true; setSaving(true);
    const before = state.cart.map(x => ({ id: x.id, stock: findProduct(x.id)!.stock }));
    const sale: Sale = {
      id: newTransactionId(), date: new Date().toISOString(), customer: name || 'Pelanggan umum',
      items: state.cart.map(x => ({ ...x, costSnapshot: Number(findProduct(x.id)?.cost || 0) })),
      total: sum, paid: Math.min(paid, sum), cashTendered: cash ? paid : Math.min(paid, sum),
      change: cash ? Math.max(0, paid - sum) : 0, payments: [], method, ...(cashierLogin() ? { cashier: cashierLogin()! } : {}), status: paid >= sum ? 'Lunas' : 'Belum lunas',
    };
    for (const x of state.cart) { const p = findProduct(x.id)!; if (!p.unlimited) p.stock = tidy(p.stock - x.qty); }
    state.sales.unshift(sale);
    if (!persist()) {
      state.sales.shift();
      for (const x of before) findProduct(x.id)!.stock = x.stock;
      busy.current = false; setSaving(false);
      return;
    }
    state.cart = [];
    if (state.cartDraftId) {
      const previous = state.cartDrafts;
      state.cartDrafts = previous.filter(d => d.id !== state.cartDraftId);
      try { localStorage.setItem('pos_cart_drafts', JSON.stringify(state.cartDrafts)); state.cartDraftId = null; }
      catch { state.cartDrafts = previous; toast('Transaksi tersimpan, tetapi draft lama belum terhapus. Hapus manual dari menu Draft.'); }
    }
    closeModal(); render(); receipt(sale); toast('Transaksi berhasil disimpan');
  }

  return <>
    <div className="payment-highlight">
      <div className="totalrow"><span>Total {qtyOf(state.cart)} item</span><span>{state.cart.length} jenis produk</span></div>
      <strong>{money(sum)}</strong>
    </div>
    <Field label="Nama pelanggan"><input id="customerName" maxLength={80} placeholder="Nama pelanggan (wajib untuk piutang)" list="contactList" autoComplete="off" value={customer} onChange={e => setCustomer(e.target.value)} /></Field>
    <datalist id="contactList">{Object.values(contacts()).map(c => <option key={c.name} value={c.name} />)}</datalist>
    <Field label="Status pembayaran"><select id="paymentType" value={type} onChange={e => changeType(e.target.value)}>
      <option value="Lunas">Lunas</option><option value="Tempo">Piutang / Bayar nanti</option></select></Field>
    <Field label="Metode pembayaran"><select id="paymethod" value={method} onChange={e => changeMethod(e.target.value)}>
      {['Tunai', 'QRIS', 'Transfer bank', 'Kartu debit', 'Belum dibayar'].map(m => <option key={m}>{m}</option>)}</select></Field>
    <Field label="Uang diterima"><input id="paid" type="number" min={0} inputMode="numeric" placeholder={String(sum)} value={paidText} onFocus={e => e.target.select()} onChange={e => setPaid(e.target.value)} /></Field>
    {cash && <div data-new className="chips cash-chips" aria-label="Uang cepat">
      {[sum, ...[...new Set([10000, 20000, 50000, 100000].map(n => Math.ceil(sum / n) * n))].filter(n => n > sum).slice(0, 3)].map(n =>
        <button type="button" key={n} className={`chip ${typed === n ? 'active' : ''}`} onClick={() => setPaid(String(n))}>{n === sum ? 'Uang pas' : money(n)}</button>)}
    </div>}
    <div className="pay-footer">
    <div className="totalbox"><div className="totalrow"><span id="balanceLabel">{cash ? 'Kembalian' : 'Sisa tagihan'}</span><strong id="change">{money(balance)}</strong></div></div>
    <button id="finishSaleButton" className="primary" style={{ width: '100%', marginTop: 13 }} disabled={saving} onClick={finish}>
      {saving ? 'Menyimpan transaksi…' : `Konfirmasi pembayaran · ${money(sum)}`}</button>
    </div>
  </>;
}
