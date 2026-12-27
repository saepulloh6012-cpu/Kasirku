import { useState } from 'react';
import { available, isWeighed, levelTotal, lineTotal, money, qtyText, readQty, sameId, stepQty, validQty } from '../calc';
import { findProduct, invalidateSearch, state, writeState } from '../store';
import { closeModal, openModal, show, toast } from '../ui';
import { persist } from '../actions';
import { isCashier } from '../role';
import { Field } from '../components/common';
import type { CartLine, Id, Product } from '../types';

export function openQtyEditor(id: Id) {
  const p = findProduct(id);
  if (!p || available(p) <= 0) return toast('Stok produk habis');
  openModal('EDIT', <QtyEditor p={p} line={state.cart.find(x => sameId(x.id, id))} />, true);
}

const emptyAddon = { name: '', sku: '', qty: '1', cost: '', price: '', stock: '1', cat: 'Makanan' };

function QtyEditor({ p, line }: { p: Product; line?: CartLine }) {
  const [qty, setQty] = useState(String(line ? line.qty : Math.min(1, available(p))));
  const kg = isWeighed(p.unit), amount = readQty(qty);
  const [useTemp, setUseTemp] = useState(Boolean(line && line.basePrice != null && line.basePrice !== p.price));
  const [temp, setTemp] = useState(String(Number(line?.basePrice ?? p.price)));
  const [useDiscount, setUseDiscount] = useState(Boolean(line?.discount));
  const [discountText, setDiscount] = useState(String(Number(line?.discount || 0)));
  const [useNote, setUseNote] = useState(Boolean(line?.note));
  const [noteText, setNote] = useState(line?.note || '');
  const [addonOpen, setAddonOpen] = useState(false);
  const [addon, setAddon] = useState(emptyAddon);
  const set = (key: keyof typeof emptyAddon) => (e: { target: { value: string } }) => setAddon({ ...addon, [key]: e.target.value });

  const price = useTemp ? Number(temp) : Number(p.price);
  const discount = useDiscount ? Number(discountText) : 0;
  const units = kg ? amount || 0 : Math.max(1, amount || 1);
  // A temporary price or discount replaces the product's price levels.
  const levels = !useTemp && !discount && p.levels?.length ? p.levels : undefined;
  const total = levels ? levelTotal(price, units, levels) : lineTotal(Math.max(0, price - discount), units);
  const step = (delta: number) => setQty(String(Math.round(Math.min(available(p), Math.max(kg ? 0.25 : 1, stepQty(amount || 1, delta, p.unit))) * 1000) / 1000).replace(/^0$/, '1'));

  function save() {
    const count = amount, note = useNote ? noteText.trim() : '';
    if (!validQty(count, p.unit) || count <= 0 || count > available(p)) return toast(kg ? `Jumlah harus kelipatan ¼ atau ⅓ ${p.unit} dan tidak melebihi stok` : 'Qty harus 1 sampai stok tersedia');
    if (!Number.isFinite(price) || price < 0 || !Number.isFinite(discount) || discount < 0 || discount > price) return toast('Harga atau diskon tidak valid');
    let extra: Product | null = null;
    const addonQty = Number(addon.qty);
    if (addonOpen) {
      const name = addon.name.trim(), sku = addon.sku.trim(), cost = Number(addon.cost), addonPrice = Number(addon.price), stock = Number(addon.stock);
      if (!name || !sku) return toast('Nama dan SKU add-on wajib diisi');
      if (state.products.some(x => String(x.sku || '').toLowerCase() === sku.toLowerCase())) return toast('SKU add-on sudah digunakan');
      if (!Number.isInteger(addonQty) || addonQty < 1 || !Number.isFinite(cost) || cost < 0 || !Number.isFinite(addonPrice) || addonPrice <= 0 || !Number.isInteger(stock) || stock < addonQty)
        return toast('Periksa qty, modal, harga jual, dan stok add-on');
      extra = { id: 'ADD-' + Date.now().toString(36).toUpperCase(), name, sku, price: addonPrice, cost, stock, cat: addon.cat };
    }
    const previousProducts = state.products.slice(), previousCart = state.cart.map(x => ({ ...x }));
    const existing = state.cart.find(x => sameId(x.id, p.id));
    const item: CartLine = { id: p.id, name: p.name, sku: p.sku, price: price - discount, basePrice: price, discount, qty: count, note, unit: p.unit, amount: levels ? total : undefined };
    if (existing) Object.assign(existing, item); else state.cart.push(item);
    if (extra) {
      state.products.unshift(extra);
      state.cart.push({ id: extra.id, name: extra.name, sku: extra.sku, price: extra.price, basePrice: extra.price, discount: 0, qty: addonQty, note: 'Add-on' });
      invalidateSearch();
    }
    // Keranjang hanya di memori; katalog ditulis ulang hanya bila ada barang baru (add-on).
    if (extra && !persist(writeState)) { state.products = previousProducts; state.cart = previousCart; invalidateSearch(); return; }
    closeModal(); show('pos'); toast(extra ? 'Item dan add-on berhasil dimasukkan' : 'Jumlah item berhasil disimpan ke keranjang');
  }

  const toggle = (id: string, label: string, on: boolean, change: (v: boolean) => void) =>
    <label><input type="checkbox" id={id} checked={on} onChange={e => change(e.target.checked)} /> {label}</label>;

  return <div className="qty-editor">
    <div className="qty-product">
      <div className="qty-avatar">{(p.name || '').slice(0, 2).toUpperCase()}</div>
      <div className="qty-product-info"><b>{p.name}</b><small>{p.sku || ''}</small></div>
      <div className="qty-product-price">{money(p.price)}<small>{p.unit ? `per ${p.unit} · ` : ''}Stok {p.unlimited ? '∞' : qtyText(Number(p.stock), p.unit)}</small></div>
    </div>
    <div className="qty-stepper">
      <button type="button" onClick={() => step(-1)} aria-label="Kurangi jumlah">−</button>
      <input id="qtyEditorValue" type={kg ? 'text' : 'number'} inputMode={kg ? 'decimal' : 'numeric'} min={1} max={p.unlimited ? undefined : Number(p.stock)} value={qty} aria-label="Jumlah produk"
        onChange={e => setQty(e.target.value.replace(kg ? /[^0-9.,]/g : /[^0-9]/g, '').slice(0, 8))} />
      <button type="button" onClick={() => step(1)} aria-label="Tambah jumlah">＋</button>
    </div>
    {p.levels?.length ? <div className="chips">{p.levels.map((l, i) =>
      <button type="button" key={i} className={`chip ${amount === l.qty ? 'active' : ''}`} disabled={l.qty > available(p)} onClick={() => setQty(String(l.qty))}>{l.name} · {money(l.price)}</button>)}</div> : null}
    {kg && !p.levels?.length && <div className="tabs">{([[0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [1, '1']] as const).map(([v, label]) =>
      <button type="button" key={v} data-new={v === 1 / 3 ? true : undefined} className={amount === v ? 'active' : ''} disabled={v > available(p)} onClick={() => setQty(String(Math.round(v * 1000) / 1000))}>{label} {p.unit}</button>)}</div>}
    <div className="qty-total"><span>Total item:</span><strong id="qtyEditorTotal">{money(total)}</strong></div>
    {!isCashier() && <><button type="button" className="qty-addon-toggle" onClick={() => setAddonOpen(!addonOpen)}>＋ Add-on</button>
    <p className="qty-addon-help">Tambah barang baru ke katalog sekaligus masukkan ke transaksi ini.</p></>}
    {addonOpen && <div className="qty-addon-panel" id="qtyAddonPanel">
      <Field label="Nama barang baru"><input id="qtyAddonName" autoFocus maxLength={100} placeholder="Nama barang" value={addon.name} onChange={set('name')} /></Field>
      <div className="formgrid">
        <Field label="SKU / Barcode"><input id="qtyAddonSku" maxLength={60} placeholder="SKU unik" value={addon.sku} onChange={set('sku')} /></Field>
        <Field label="Qty add-on"><input id="qtyAddonQty" type="number" min={1} inputMode="numeric" value={addon.qty} onChange={set('qty')} /></Field>
        <Field label="Harga modal / unit"><input id="qtyAddonCost" type="number" min={0} inputMode="numeric" placeholder="0" value={addon.cost} onChange={set('cost')} /></Field>
        <Field label="Harga jual / unit"><input id="qtyAddonPrice" type="number" min={1} inputMode="numeric" placeholder="Harga jual" value={addon.price} onChange={set('price')} /></Field>
        <Field label="Stok awal"><input id="qtyAddonStock" type="number" min={1} inputMode="numeric" value={addon.stock} onChange={set('stock')} /></Field>
        <Field label="Kategori"><select id="qtyAddonCategory" value={addon.cat} onChange={set('cat')}>
          {['Makanan', 'Minuman', 'Rumah Tangga', 'Lainnya'].map(c => <option key={c}>{c}</option>)}</select></Field>
      </div>
      <small className="tool-note">Barang add-on akan disimpan ke katalog dan stoknya tercatat. Qty add-on tidak boleh melebihi stok awal.</small>
    </div>}
    <div className="qty-extra">
      {toggle('qtyTempPrice', 'ubah harga sementara', useTemp, setUseTemp)}
      {useTemp && <Field label="Harga sementara / unit (Rp)"><input id="qtyTempPriceValue" type="number" min={0} inputMode="numeric" value={temp} onChange={e => setTemp(e.target.value)} /></Field>}
      {toggle('qtyDiscount', 'ubah diskon per jumlah', useDiscount, setUseDiscount)}
      {useDiscount && <Field label="Diskon per item (Rp)"><input id="qtyDiscountValue" type="number" min={0} inputMode="numeric" value={discountText} onChange={e => setDiscount(e.target.value)} /></Field>}
      {toggle('qtyNote', 'tambah catatan singkat', useNote, setUseNote)}
      {useNote && <Field label="Catatan item"><input id="qtyNoteValue" maxLength={120} placeholder="Contoh: tanpa es" value={noteText} onChange={e => setNote(e.target.value)} /></Field>}
    </div>
    <button className="primary qty-save" onClick={save}>SIMPAN</button>
  </div>;
}
