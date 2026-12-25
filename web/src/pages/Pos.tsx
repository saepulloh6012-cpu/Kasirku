import { useEffect, useMemo, useState } from 'react';
import { money, qtyOf, totalOf } from '../calc';
import { categoryList, findProducts, state } from '../store';
import { show } from '../ui';
import { Empty, Head, VirtualList } from '../components/common';
import { PosProductRow } from '../components/rows';
import { editCart } from '../modals/Cart';
import { checkout } from '../modals/Checkout';
import { openBarcodeScanner } from '../modals/Scanner';

export function Pos() {
  const [text, setText] = useState(state.search);
  const [term, setTerm] = useState(state.search);
  useEffect(() => { const t = setTimeout(() => setTerm(text), 140); return () => clearTimeout(t); }, [text]);
  const shown = useMemo(() => findProducts(term), [term]);
  const { cart } = state;
  return <>
    <Head><span className="pill">● Siap transaksi</span></Head>
    <div className="productsearch">
      <div className="search"><span>⌕</span><input id="posSearch" value={text} placeholder="Cari nama, SKU, atau barcode..." autoComplete="off"
        onChange={e => { state.search = e.target.value; setText(e.target.value); }} /></div>
      <button className="scan" onClick={() => openBarcodeScanner('posSearch')} aria-label="Pindai barcode">▦</button>
    </div>
    <div className="pos-search-hint">Ketuk produk untuk mengatur jumlah, harga, diskon, atau catatan sebelum masuk ke keranjang.</div>
    <div className="chips">{['Semua', ...categoryList()].map(c =>
      <button key={c} className={`chip ${state.category === c ? 'active' : ''}`} onClick={() => { state.category = c; show('pos'); }}>{c}</button>)}</div>
    <div className="section"><h2>Pilih produk</h2><small id="posCount" style={{ color: 'var(--muted)', fontSize: 11 }}>{shown.length.toLocaleString('id-ID')} item</small></div>
    <VirtualList id="posProductList" items={shown} rowHeight={58} resetKey={term} busy={text !== term} empty="Produk tidak ditemukan." row={p => <PosProductRow p={p} />} />
    {cart.length ? <div className="cartbar">
      <button className="secondary" onClick={editCart}>Keranjang ({qtyOf(cart)})</button>
      <div style={{ textAlign: 'right', marginLeft: 'auto', marginRight: 10 }}><small>Total belanja</small><b>{money(totalOf(cart))}</b></div>
      <button className="primary" onClick={checkout}>Bayar →</button>
    </div> : <Empty>Pilih produk untuk memulai transaksi.</Empty>}
  </>;
}
