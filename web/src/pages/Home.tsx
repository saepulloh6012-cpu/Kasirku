import { money, outstanding, receivedInRange, saleProfit } from '../calc';
import { state } from '../store';
import { go } from '../ui';
import { Empty, Head, Section } from '../components/common';
import { StatusBadge } from '../components/rows';
import { isCashier } from '../role';
import { productForm } from '../modals/ProductForm';

export function Home() {
  const { sales, products, cartDrafts } = state;
  const isToday = (d: string) => new Date(d).toDateString() === new Date().toDateString();
  const today = sales.filter(s => isToday(s.date));
  const revenue = today.reduce((a, s) => a + s.total, 0);
  const income = today.reduce((a, s) => a + receivedInRange(s, 1), 0) + sales.filter(s => !today.includes(s))
    .reduce((a, s) => a + (s.payments || []).filter(p => isToday(p.date)).reduce((n, p) => n + Number(p.amount || 0), 0), 0);
  const profit = today.reduce((a, s) => a + saleProfit(s), 0);
  const debt = sales.reduce((a, s) => a + outstanding(s), 0);
  const low = products.filter(p => !p.unlimited && Number(p.stock) > 0 && Number(p.stock) <= 10).length;
  const card = (label: string, value: string, sub: string, dark = false) =>
    <div className={dark ? 'card dark' : 'card'}><label>{label}</label><div className="amount">{value}</div><div className="sub">{sub}</div></div>;
  const action = (icon: string, label: string, run: () => void) =>
    <button className="action" onClick={run}><i>{icon}</i>{label}</button>;
  return <>
    <Head><span className="pill">● Toko aktif</span></Head>
    <div className="summary">
      {card('Penjualan hari ini', money(revenue), `${today.length} transaksi tercatat`, true)}
      {card('Pendapatan masuk', money(income), 'Uang diterima hari ini')}
      {!isCashier() && card('Keuntungan kotor', money(profit), 'Penjualan dikurangi modal barang')}
      {card('Total piutang', money(debt), 'Sisa tagihan pelanggan')}
    </div>
    <Section title="Perlu perhatian"><button onClick={() => go('products')}>Kelola produk →</button></Section>
    <div className="quickstats operational-alerts">
      <button className="mini alert-tile" onClick={() => go('products')}><small>Stok habis</small><b>{products.filter(p => !p.unlimited && Number(p.stock) <= 0).length} produk</b></button>
      <button className="mini alert-tile" onClick={() => go('products')}><small>Stok menipis (≤10)</small><b>{low} produk</b></button>
      <button className="mini alert-tile" onClick={() => go('drafts')}><small>Draft aktif</small><b>{cartDrafts.length} pesanan</b></button>
    </div>
    <Section title="Aksi cepat" />
    <div className="actions">
      {action('▣', 'Mulai Kasir', () => go('pos'))}
      {!isCashier() && action('＋', 'Tambah Produk', () => productForm())}
      {!isCashier() && action('⇧', 'Stok Masuk', () => go('purchases'))}
      {action('◷', 'Piutang', () => go('receivables'))}
    </div>
    <Section title="Ringkasan hari ini">{!isCashier() && <button onClick={() => go('reports')}>Lihat laporan →</button>}</Section>
    <div className="quickstats">
      <div className="mini"><small>Transaksi</small><b>{today.length}</b></div>
      <div className="mini"><small>Rata-rata</small><b>{money(today.length ? revenue / today.length : 0)}</b></div>
      <div className="mini"><small>Stok menipis</small><b>{low}</b></div>
    </div>
    <Section title="Transaksi terbaru"><button onClick={() => go('history')}>Semua →</button></Section>
    {sales.length ? sales.slice(0, 4).map(s => <div className="listrow" key={s.id}>
      <div className="picon">🧾</div>
      <div className="grow"><b>{s.id}</b><small>{new Date(s.date).toLocaleString('id-ID')} · {s.customer || 'Pelanggan umum'}</small></div>
      <div className="right">{money(s.total)}<br /><StatusBadge sale={s} withAmount /></div>
    </div>) : <Empty>Belum ada transaksi.</Empty>}
  </>;
}
