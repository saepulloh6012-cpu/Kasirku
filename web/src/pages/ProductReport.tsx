import { useState } from 'react';
import { money, qtyText } from '../calc';
import { exportProductStats } from '../data';
import { productStats } from '../reports';
import { Empty, Section } from '../components/common';
import type { Sale } from '../types';

export function ProductReport({ sales }: { sales: Sale[] }) {
  const [by, setBy] = useState<'qty' | 'profit'>('qty');
  const stats = productStats(sales).sort((a, b) => b[by] - a[by]);
  return <div data-new>
    <Section title="Laporan per produk"><button onClick={() => exportProductStats(stats)}>Ekspor CSV ↓</button></Section>
    <div className="tabs">
      <button className={by === 'qty' ? 'active' : ''} onClick={() => setBy('qty')}>Terlaris</button>
      <button className={by === 'profit' ? 'active' : ''} onClick={() => setBy('profit')}>Laba terbesar</button>
    </div>
    <div id="productStats">{stats.length ? stats.slice(0, 10).map((x, n) => <div className="listrow" key={x.id}>
      <div className="grow"><b>{n + 1}. {x.name}</b><small>Terjual {qtyText(x.qty, x.unit)} · omzet {money(x.revenue)}</small></div>
      <div className="right">{money(x.profit)}<br /><small>laba</small></div>
    </div>) : <Empty>Belum ada penjualan pada periode ini.</Empty>}</div>
  </div>;
}
