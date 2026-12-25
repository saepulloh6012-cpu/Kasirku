import { useEffect, useState } from 'react';
import { state } from '../store';
import { downloadProductTemplate, exportProductsCSV } from '../data';
import { Head, VirtualList } from '../components/common';
import { InventoryRow } from '../components/rows';
import { isCashier } from '../role';
import { productForm } from '../modals/ProductForm';
import { openBarcodeScanner } from '../modals/Scanner';
import { useChunkedFilter } from '../useChunkedFilter';
import type { Product } from '../types';

export function Products() {
  const [text, setText] = useState('');
  const [term, setTerm] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(text.toLowerCase()), 100); return () => clearTimeout(t); }, [text]);
  const rows = useChunkedFilter<Product>(state.products, term, (p, q) => (p.name + ' ' + p.sku + ' ' + (p.barcode || '') + ' ' + p.id).toLowerCase().includes(q));
  return <div className="product-page">
    {!isCashier() && <><Head><button className="primary" onClick={() => productForm()}>＋ Tambah produk</button></Head>
    <div className="product-tools">
      <button className="tool-btn primary-lite" onClick={() => document.getElementById('productImportFile')!.click()}>↑ Import</button>
      <button className="tool-btn" onClick={downloadProductTemplate}>↓ Template</button>
      <button className="tool-btn" onClick={exportProductsCSV}>⇧ Ekspor</button>
    </div>
    <p className="product-hint">CSV maks. 25 MB · SKU unik untuk pembaruan data.</p></>}
    <div className="productsearch">
      <div className="search"><span>⌕</span><input id="prodSearch" placeholder="Cari nama produk, SKU..." autoComplete="off" value={text} onChange={e => setText(e.target.value)} /></div>
      <button className="scan" onClick={() => openBarcodeScanner('prodSearch')} aria-label="Pindai barcode">▦</button>
    </div>
    <div id="productList-host">{rows && <VirtualList id="productList" items={rows} rowHeight={64} resetKey={term ?? ''} empty="Produk tidak ditemukan." row={p => <InventoryRow p={p} />} />}</div>
  </div>;
}
