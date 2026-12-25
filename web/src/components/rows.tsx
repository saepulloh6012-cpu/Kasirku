import { collected, money, outstanding } from '../calc';
import { openQtyEditor } from '../modals/QtyEditor';
import { collectReceivable } from '../modals/Receivable';
import { isCashier } from '../role';
import { productForm } from '../modals/ProductForm';
import { showSaleDetail } from '../modals/Sale';
import type { Product, Sale } from '../types';

export function PosProductRow({ p }: { p: Product }) {
  const available = p.unlimited || p.stock > 0, open = () => openQtyEditor(p.id);
  return <div className={`product compact-product pos-product pos-tap-product ${!available ? 'is-out-of-stock' : ''}`}
    role="button" tabIndex={available ? 0 : -1} aria-disabled={available ? undefined : true}
    onClick={available ? open : undefined}
    onKeyDown={available ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } } : undefined}
    aria-label={available ? `Atur jumlah ${p.name}` : `${p.name} stok habis`}>
    <div className="pinfo"><b>{p.name}</b><small>{p.sku} · Stok <span className={!p.unlimited && p.stock <= 10 ? 'stocklow' : ''}>{p.unlimited ? '∞' : p.stock}</span></small></div>
    <div className="pprice"><b>{money(p.price)}</b><small>{!available && p.stock === 0 ? 'Habis' : 'Ketuk untuk atur qty'}</small></div>
    <span className="add" aria-hidden="true">＋</span>
  </div>;
}

export const InventoryRow = ({ p }: { p: Product }) =>
  <div className="product compact-product inventory-product">
    <div className="pinfo"><b>{p.name}</b><small>{p.sku} · Modal {money(p.cost)}{p.rack ? ` · Rak ${p.rack}` : ''}</small></div>
    <div className="pprice"><b>{money(p.price)}</b><small className={!p.unlimited && p.stock <= 10 ? 'stocklow' : ''}>Stok {p.unlimited ? '∞' : p.stock}</small></div>
    {!isCashier() && <button className="add" onClick={() => productForm(p.id)} aria-label={`Edit ${p.name}`}>✎</button>}
  </div>;

export const StatusBadge = ({ sale, withAmount }: { sale: Sale; withAmount?: boolean }) => {
  const due = outstanding(sale);
  return <span className={`badge ${due > 0 ? 'warn' : ''}`}>{due > 0 ? (withAmount ? `Sisa ${money(due)}` : 'Belum lunas') : 'Lunas'}</span>;
};

const bare = { width: '100%', border: 0, background: 'transparent', textAlign: 'left', color: 'inherit' } as const;

export const SaleRow = ({ s }: { s: Sale }) =>
  <button type="button" className="listrow history-row" onClick={() => showSaleDetail(s.id)} style={bare}>
    <div className="picon">🧾</div>
    <div className="grow"><b>{s.id}</b><small>{new Date(s.date).toLocaleString('id-ID')} · {(s.items || []).length} jenis produk · {s.method || '—'}</small></div>
    <div className="right">{money(s.total)}<br /><StatusBadge sale={s} /></div>
  </button>;

export const RecentSaleButton = ({ s }: { s: Sale }) =>
  <button className="listrow history-row" onClick={() => showSaleDetail(s.id)} style={bare}>
    <div className="picon">🧾</div>
    <div className="grow"><b>{s.id} · {s.customer || 'Pelanggan umum'}</b><small>{new Date(s.date).toLocaleDateString('id-ID')} · {s.method || '—'}</small></div>
    <div className="right">{money(s.total)}<br /><StatusBadge sale={s} withAmount /></div>
  </button>;

export const ReceivableRow = ({ s }: { s: Sale }) =>
  <div className="listrow">
    <div className="picon">👤</div>
    <div className="grow"><b>{s.customer || 'Pelanggan umum'}</b>
      <small>{s.id} · {new Date(s.date).toLocaleDateString('id-ID')} · Total {money(s.total)}</small>
      <small>Sudah dibayar {money(collected(s))}</small></div>
    <div className="right">{money(outstanding(s))}<br />
      <button className="primary" style={{ marginTop: 6, padding: '7px 9px' }} onClick={() => collectReceivable(s.id)}>Bayar</button></div>
  </div>;
