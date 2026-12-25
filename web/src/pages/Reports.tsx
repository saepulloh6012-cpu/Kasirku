import { dateInRange, isWeighed, money, outstanding, receivedInRange, reportChartData, saleProfit } from '../calc';
import { state } from '../store';
import { go, show } from '../ui';
import { exportSales } from '../data';
import { Empty, Section } from '../components/common';
import { RecentSaleButton } from '../components/rows';
import { ProductReport } from './ProductReport';
import type { Period } from '../types';

export function Reports() {
  const period = state.reportPeriod, days = period === '7 hari' ? 7 : period === '30 hari' ? 30 : null;
  const filtered = state.sales.filter(s => dateInRange(s.date, days));
  const sum = filtered.reduce((a, s) => a + Number(s.total || 0), 0);
  const income = state.sales.reduce((a, s) => a + receivedInRange(s, days), 0);
  const profit = filtered.reduce((a, s) => a + saleProfit(s), 0);
  const debt = filtered.reduce((a, s) => a + outstanding(s), 0);
  const qty = filtered.reduce((a, s) => a + (s.items || []).reduce((n, i) => n + (isWeighed(i.unit) ? 1 : Number(i.qty || 0)), 0), 0); // a weighed line counts as one item
  const chart = reportChartData(filtered, period);
  const card = (label: string, value: string, sub: string, dark = false) =>
    <div className={dark ? 'card dark' : 'card'}><label>{label}</label><div className="amount">{value}</div><div className="sub">{sub}</div></div>;
  return <>
    <div className="tabs">{(['7 hari', '30 hari', 'Semua'] as Period[]).map(x =>
      <button key={x} className={period === x ? 'active' : ''} onClick={() => { state.reportPeriod = x; show('reports'); }}>{x}</button>)}</div>
    <div className="summary">
      {card('Penjualan / omzet', money(sum), `${filtered.length} transaksi`, true)}
      {card('Pendapatan diterima', money(income), 'Pembayaran masuk pada periode')}
      {card('Keuntungan kotor', money(profit), 'Omzet − HPP')}
      {card('Sisa piutang transaksi', money(debt), 'Belum tertagih')}
    </div>
    <div className="quickstats" style={{ marginTop: 10 }}>
      <div className="mini"><small>Produk terjual</small><b>{qty} unit</b></div>
      <div className="mini"><small>Rata-rata transaksi</small><b>{money(filtered.length ? sum / filtered.length : 0)}</b></div>
      <div className="mini"><small>Belum lunas</small><b>{filtered.filter(s => outstanding(s) > 0).length}</b></div>
    </div>
    {filtered.some(s => (s.items || []).some(i => i.costEstimated)) && <p className="badge warn">Sebagian HPP transaksi lama menggunakan estimasi dari modal produk saat migrasi.</p>}
    <Section title={`Tren penjualan · ${period}`}><button onClick={exportSales}>Ekspor CSV ↓</button></Section>
    <div className="chart" role="img" aria-label="Grafik penjualan aktual berdasarkan transaksi">
      {chart.map((x, n) => <div key={n} className="barcol" title={`${x.label}: ${money(x.value)}`}>
        <div className="bar" style={{ height: `${x.height}%` }} /><small>{x.label}</small></div>)}
    </div>
    <div className="chart-caption">{chart.some(x => x.value > 0) ? 'Grafik dihitung dari transaksi tersimpan.' : 'Belum ada penjualan pada periode ini.'}</div>
    <ProductReport sales={filtered} />
    <Section title="Transaksi terbaru"><button onClick={() => go('history')}>Riwayat →</button></Section>
    {filtered.length ? filtered.slice(0, 5).map(s => <RecentSaleButton key={s.id} s={s} />) : <Empty>Belum ada transaksi pada periode ini.</Empty>}
  </>;
}
