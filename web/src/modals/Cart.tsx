import { useState } from 'react';
import { available, levelTotal, money, qtyOf, qtyText, sameId, stepQty, subtotal, totalOf } from '../calc';
import { cashierName, findProduct, persistDrafts, state } from '../store';
import { closeModal, go, openModal, show, toast } from '../ui';
import { resetCartIfEmpty } from '../actions';
import { Field } from '../components/common';
import { openQtyEditor } from './QtyEditor';
import { checkout } from './Checkout';
import type { Draft, Id } from '../types';

function refreshCart() {
  resetCartIfEmpty();
  if (state.page === 'pos') show('pos');
  if (state.cart.length) editCart(); else closeModal();
}
function changeQty(id: Id, delta: number) {
  const line = state.cart.find(x => sameId(x.id, id)), p = findProduct(id);
  if (!line || !p) return;
  const next = stepQty(line.qty, delta, line.unit);
  if (delta > 0 && next > available(p)) return toast('Jumlah melebihi stok tersedia');
  line.qty = next;
  if (line.amount != null) line.amount = levelTotal(line.price, next, p.levels);
  if (line.qty <= 0) state.cart = state.cart.filter(x => !sameId(x.id, id));
  refreshCart();
}
function removeLine(id: Id) {
  state.cart = state.cart.filter(x => !sameId(x.id, id));
  refreshCart();
  toast('Produk dihapus dari keranjang');
}

export function editCart() {
  if (!state.cart.length) return toast('Keranjang masih kosong');
  openModal('Keranjang belanja', <>
    {state.cart.map(x => <div className="cart-editor-row" key={x.id}>
      <div style={{ minWidth: 0 }}>
        <b style={{ display: 'block', fontSize: 13 }}>{x.name}</b>
        <small style={{ color: 'var(--muted)' }}>{money(x.price)} / item · {money(subtotal(x))}{x.note ? ' · ' + x.note : ''}</small>
        <div className="qty-control" style={{ marginTop: 7 }}>
          <button onClick={() => changeQty(x.id, -1)} aria-label="Kurangi jumlah">−</button>
          <b>{qtyText(x.qty, x.unit)}</b>
          <button onClick={() => changeQty(x.id, 1)} aria-label="Tambah jumlah">＋</button>
          <button className="remove-line" onClick={() => removeLine(x.id)} aria-label="Hapus produk">×</button>
        </div>
      </div>
      <button className="secondary" onClick={() => openQtyEditor(x.id)}>Edit</button>
    </div>)}
    <div className="totalbox"><div className="totalrow"><span>{qtyOf(state.cart)} item</span><strong>{money(totalOf(state.cart))}</strong></div></div>
    <div className="cart-editor-actions">
      <button className="secondary" onClick={saveDraft}>Simpan draft</button>
      <button className="primary" onClick={() => { closeModal(); checkout(); }}>Lanjut pembayaran</button>
    </div>
  </>);
}

const currentDraft = () => state.cartDraftId ? state.cartDrafts.find(x => x.id === state.cartDraftId) : undefined;

function saveDraft() {
  if (!state.cart.length) return toast('Keranjang masih kosong');
  const existing = currentDraft();
  openModal(existing ? 'Perbarui draft' : 'Simpan draft transaksi', <DraftForm existing={existing} />);
}

function DraftForm({ existing }: { existing?: Draft }) {
  const [customer, setCustomer] = useState(existing?.customer || '');
  const [note, setNote] = useState(existing?.note || '');
  function confirmSave() {
    const name = customer.trim();
    if (!name) return toast('Nama pelanggan wajib diisi sebelum menyimpan draft');
    if (!state.cart.length) return toast('Keranjang kosong');
    const now = new Date().toISOString(), old = currentDraft();
    const draft: Draft = {
      id: old?.id || 'DRF-' + Date.now().toString(36).toUpperCase(), customer: name, note: note.trim(),
      createdAt: old?.createdAt || now, updatedAt: now, cashier: cashierName(),
      items: state.cart.map(x => ({ ...x })), qty: qtyOf(state.cart), total: totalOf(state.cart),
    };
    const previous = state.cartDrafts.map(x => ({ ...x }));
    const at = state.cartDrafts.findIndex(x => x.id === draft.id);
    if (at >= 0) state.cartDrafts[at] = draft; else state.cartDrafts.unshift(draft);
    if (!persistDrafts()) {
      state.cartDrafts = previous;
      return toast('Draft gagal disimpan. Data keranjang tetap dipertahankan. Periksa kapasitas penyimpanan.');
    }
    state.cart = []; state.cartDraftId = null; closeModal(); go('drafts');
    toast('Draft pelanggan ' + name + ' berhasil disimpan. Belum dihitung sebagai omzet.');
  }
  return <>
    <div className="payment-highlight">
      <div className="totalrow"><span>{qtyOf(state.cart)} item · {state.cart.length} produk</span><strong>{money(totalOf(state.cart))}</strong></div>
      <small>Draft belum mengurangi stok dan belum masuk omzet.</small>
    </div>
    <div className="field"><label>Nama pelanggan <span style={{ color: '#c44747' }}>*</span></label>
      <input id="draftCustomer" maxLength={80} required autoComplete="name" placeholder="Masukkan nama pelanggan" value={customer} onChange={e => setCustomer(e.target.value)} /></div>
    <Field label="Catatan draft (opsional)"><input id="draftNote" maxLength={160} placeholder="Contoh: tunggu konfirmasi / revisi pesanan" value={note} onChange={e => setNote(e.target.value)} /></Field>
    <p className="tool-note">Nama pelanggan wajib agar draft mudah dikenali. Pastikan nama benar sebelum disimpan.</p>
    <button className="primary" style={{ width: '100%', marginTop: 10 }} onClick={confirmSave}>Simpan draft</button>
  </>;
}
