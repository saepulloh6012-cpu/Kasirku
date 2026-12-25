import { useState } from 'react';
import { sameId, validQty } from '../calc';
import { categoryList, findProduct, invalidateSearch, state } from '../store';
import { closeModal, openModal, show, toast } from '../ui';
import { persist } from '../actions';
import { Field } from '../components/common';
import type { Id, Product } from '../types';

export function productForm(id?: Id) {
  const p = id == null ? undefined : findProduct(id);
  openModal(id != null ? 'Edit produk' : 'Tambah produk', <ProductForm id={id} p={p} />);
}

function ProductForm({ id, p }: { id?: Id; p?: Product }) {
  const [form, setForm] = useState({
    name: p?.name ?? '', sku: p?.sku ?? '', cat: p ? p.cat ?? 'Makanan' : 'Makanan',
    cost: String(p?.cost ?? ''), price: String(p?.price ?? ''), stock: String(p?.stock ?? ''), unit: p?.unit ?? '',
    unlimited: p?.unlimited ? '1' : '',
  });
  const bind = (key: keyof typeof form) => ({
    value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }),
  });
  function save() {
    const name = form.name.trim(), sku = form.sku.trim();
    const price = Number(form.price), cost = Number(form.cost), stock = Number(form.stock);
    if (!name || !sku || !Number.isFinite(price) || price <= 0 || !Number.isFinite(cost) || cost < 0 || !validQty(stock, form.unit) || stock < 0)
      return toast('Periksa nama, SKU, harga modal, harga jual, dan stok');
    if (state.products.some(x => String(x.sku || '').toLowerCase() === sku.toLowerCase() && String(x.id) !== String(id ?? null)))
      return toast('SKU sudah digunakan');
    const data: Product = { ...(id != null ? findProduct(id) : undefined), id: id ?? Date.now(), name, sku, price, cost, stock, cat: form.cat };
    if (form.unit === 'kg') data.unit = 'kg'; else delete data.unit;
    if (form.unlimited) data.unlimited = true; else delete data.unlimited;
    const previous = state.products.slice();
    if (id != null) state.products = state.products.map(x => (sameId(x.id, id) ? data : x)); else state.products.unshift(data);
    invalidateSearch();
    if (!persist()) { state.products = previous; return; }
    closeModal(); show('products'); toast('Produk tersimpan');
  }
  return <>
    <Field label="Nama produk"><input id="pn" placeholder="Nama produk" {...bind('name')} /></Field>
    <div className="formgrid">
      <Field label="SKU / Barcode"><input id="psku" placeholder="SKU" {...bind('sku')} /></Field>
      <Field label="Kategori"><select id="pcat" {...bind('cat')}>{categoryList(p?.cat).map(c => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Satuan"><select id="punit" {...bind('unit')}><option value="">Pcs</option><option value="kg">Kg</option></select></Field>
      <Field label="Harga modal"><input id="pcost" type="number" {...bind('cost')} /></Field>
      <Field label="Harga jual"><input id="pprice" type="number" {...bind('price')} /></Field>
      <Field label="Stok"><input id="pstock" type="number" disabled={!!form.unlimited} {...bind('stock')} /></Field>
      <Field label="Stok tak terbatas"><input id="punlimited" type="checkbox" checked={!!form.unlimited}
        onChange={e => setForm({ ...form, unlimited: e.target.checked ? '1' : '', stock: form.stock || '0' })} /></Field>
    </div>
    <button className="primary" style={{ width: '100%' }} onClick={save}>Simpan produk</button>
  </>;
}
