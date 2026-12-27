import { useState } from 'react';
import { isWeighed, money, qtyText, readQty, tidy, validQty } from '../calc';
import { findProduct, state } from '../store';
import { show, toast } from '../ui';
import { persist } from '../actions';
import { Empty, Field, Section, VirtualList } from '../components/common';
import { useChunkedFilter } from '../useChunkedFilter';
import type { Product, Purchase } from '../types';

const fold = (s: string) => s.normalize('NFKC').toLocaleLowerCase('id-ID');

export function Purchases() {
  const [supplier, setSupplier] = useState('');
  const [reference, setReference] = useState('');
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [qty, setQty] = useState('1');
  const [cost, setCost] = useState('0');
  const [pack, setPack] = useState(1);
  const found = useChunkedFilter<Product>(state.products, term, (p, q) => fold(`${p.name || ''} ${p.sku || ''} ${p.barcode || ''}`).includes(q));

  function search(value: string) { setText(value); setTerm(fold(value.trim())); setSelected(null); setPack(1); }
  function select(p: Product) { setSelected(p); setPack(1); setText(p.name); setCost(String(p.cost)); }
  function save() {
    const count = readQty(qty) * pack, price = Number(cost) / pack, p = selected && findProduct(selected.id);
    if (!p || !validQty(count, p.unit) || count <= 0 || cost.trim() === '' || !Number.isFinite(price) || price < 0)
      return toast('Pilih produk dan periksa jumlah/harga modal');
    if (p.unlimited) return toast('Produk berstok tak terbatas tidak perlu stok masuk');
    const oldStock = p.stock, oldCost = p.cost;
    p.stock = tidy(p.stock + count); p.cost = price;
    const record: Purchase = { id: 'IN-' + Date.now().toString(36).toUpperCase(), date: new Date().toISOString(), productId: p.id,
      productName: p.name, sku: p.sku, qty: count, cost: price, supplier: supplier.trim(), reference: reference.trim() };
    state.purchaseHistory.unshift(record);
    if (!persist()) { p.stock = oldStock; p.cost = oldCost; state.purchaseHistory.shift(); return; }
    show('purchases'); toast('Stok berhasil ditambahkan dan dicatat');
  }

  return <>
    <p className="tool-note">Catat penerimaan barang. Pilihan produk akan direset setiap kali pencarian diubah.</p>
    <Field label="Supplier"><input id="purchaseSupplier" placeholder="Nama supplier" value={supplier} onChange={e => setSupplier(e.target.value)} /></Field>
    <Field label="No. referensi / faktur"><input id="purchaseRef" placeholder="Opsional" value={reference} onChange={e => setReference(e.target.value)} /></Field>
    <Field label="Cari produk"><input id="purchaseSearch" placeholder="Nama produk / SKU" value={text} onChange={e => search(e.target.value)} /></Field>
    <div id="purchaseProductResults">
      {selected ? <div className="badge">Dipilih: {selected.name} · SKU {selected.sku}</div>
        : !found ? <Empty>Pilih produk dari hasil pencarian.</Empty>
        : found.length ? found.slice(0, 20).map(p => <button key={p.id} className="secondary" style={{ width: '100%', margin: '3px 0', textAlign: 'left' }} onClick={() => select(p)}>{p.name} · {p.sku} · stok {p.unlimited ? '∞' : qtyText(p.stock, p.unit)}</button>)
        : <Empty>Produk tidak ditemukan.</Empty>}
    </div>
    {selected?.levels?.some(l => l.qty > 1) && <Field label="Satuan masuk"><select id="purchaseUnit" value={pack}
      onChange={e => { const n = Number(e.target.value); setPack(n); setCost(String(Math.round(selected.cost * n))); }}>
      <option value={1}>{selected.unit || 'pcs'}</option>
      {selected.levels.filter(l => l.qty > 1).map((l, i) => <option key={i} value={l.qty}>{l.name} (isi {l.qty})</option>)}</select></Field>}
    <div className="formgrid">
      <Field label="Jumlah masuk"><input id="purchaseQty" type="number" min={isWeighed(selected?.unit) ? 0.25 : 1} step={isWeighed(selected?.unit) ? 0.25 : 1} inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} /></Field>
      <Field label="Harga modal/unit"><input id="purchaseCost" type="number" min={0} inputMode="numeric" value={cost} onChange={e => setCost(e.target.value)} /></Field>
    </div>
    <button className="primary" style={{ width: '100%' }} onClick={save}>Simpan stok masuk</button>
    <Section title="Riwayat penerimaan"><small>{state.purchaseHistory.length} catatan</small></Section>
    {state.purchaseHistory.length ? state.purchaseHistory.slice(0, 8).map(x => <div className="listrow" key={x.id}>
      <div className="picon">📦</div>
      <div className="grow"><b>{x.productName} · +{qtyText(x.qty, findProduct(x.productId)?.unit)}</b><small>{x.supplier || 'Supplier tidak diisi'} · {x.reference || 'Tanpa referensi'} · {new Date(x.date).toLocaleDateString('id-ID')}</small></div>
      <div className="right">{money(x.cost)}</div>
    </div>) : <Empty>Belum ada penerimaan stok.</Empty>}
    <Section title="Stok saat ini" />
    <VirtualList id="purchaseStockList" items={state.products} rowHeight={48} empty="Belum ada produk."
      row={p => <div className="listrow compact-stock-row"><div className="grow"><b>{p.name}</b><small>{p.sku}</small></div><div className="right">{p.unlimited ? '∞' : p.unit ? qtyText(p.stock, p.unit) : p.stock + ' unit'}</div></div>} />
  </>;
}
