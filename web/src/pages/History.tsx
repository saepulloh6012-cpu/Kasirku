import { useState } from 'react';
import { state } from '../store';
import { Field, Head, VirtualList } from '../components/common';
import { SaleRow } from '../components/rows';

export function History() {
  const [query, setQuery] = useState(state.historyQuery);
  const q = query.trim().toLocaleLowerCase('id-ID');
  const rows = state.sales.filter(s => !q || [s.id, s.customer, s.method, ...(s.items || []).map(i => i.name)].join(' ').toLocaleLowerCase('id-ID').includes(q));
  return <>
    <Head />
    <Field label="Cari transaksi, pelanggan, atau produk"><input id="historySearch" value={query} placeholder="Nomor transaksi / pelanggan / produk"
      onChange={e => { state.historyQuery = e.target.value; setQuery(e.target.value); }} /></Field>
    <div id="historyResults">
      <div className="virtual-meta"><span>Riwayat penjualan</span><strong>{rows.length.toLocaleString('id-ID')} dari {state.sales.length.toLocaleString('id-ID')} transaksi</strong></div>
      <VirtualList id="historyList" items={rows} resetKey={q} empty="Transaksi tidak ditemukan." row={s => <SaleRow s={s} />} />
    </div>
  </>;
}
