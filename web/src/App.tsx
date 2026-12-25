import { memo, type ReactNode } from 'react';
import { cashierName, state, storeName } from './store';
import { closeModal, go, toast, ui } from './ui';
import { importProductsFile, restoreBackupFile } from './data';
import { LOGO } from './logo';
import { Icon, type IconName } from './components/Icon';
import { Home } from './pages/Home';
import { Pos } from './pages/Pos';
import { Products } from './pages/Products';
import { Reports } from './pages/Reports';
import { Drafts } from './pages/Drafts';
import { History } from './pages/History';
import { Purchases } from './pages/Purchases';
import { Customers, Menu, Receivables, Settings } from './pages/Others';
import { Closing } from './pages/Closing';
import { isCashier, ownerOnly } from './role';
import type { PageKey } from './types';

const pages: Record<PageKey, () => ReactNode> = {
  home: Home, pos: Pos, products: Products, reports: Reports, menu: Menu, drafts: Drafts,
  history: History, closing: Closing, purchases: Purchases, receivables: Receivables, customers: Customers, settings: Settings,
};
const titles: Record<PageKey, string> = {
  home: 'Beranda', pos: 'Kasir', products: 'Produk', reports: 'Laporan', menu: 'Manajemen', drafts: 'Draft transaksi',
  history: 'Riwayat transaksi', closing: 'Tutup kas', purchases: 'Stok masuk', receivables: 'Piutang', settings: 'Pengaturan toko', customers: 'Pelanggan',
};
const nav: [PageKey & IconName, string][] = [['home', 'Beranda'], ['pos', 'Kasir'], ['products', 'Produk'], ['reports', 'Laporan'], ['menu', 'Menu']];

/** Redraws only when a screen is shown again, so toasts and dialogs leave it (and its scroll) alone. */
const Screen = memo(function Screen({ view, revision }: { view: PageKey; revision: number }) {
  const Page = pages[view];
  return <div key={view} className="page-enter"><div key={revision}><Page /></div></div>;
});

export function App() {
  const { modal, toast: note } = ui;
  return <>
    <div className="app">
      <header className="top">
        <div className="brand"><img className="logo" src={LOGO} alt="Logo Kasirku" /><div><b id="pageTitle">{titles[state.page]}</b><small id="storeLabel">{storeName()} · {cashierName()}</small></div></div>
        <div className="topright">
          <button className="icon" onClick={() => toast('Notifikasi: semua aktivitas terbaru')} aria-label="Notifikasi"><Icon name="bell" /></button>
          <button className="icon" onClick={() => go('settings')} aria-label="Pengaturan"><Icon name="gear" /></button>
        </div>
      </header>
      <main className="content" id="view"><Screen view={ui.view} revision={ui.revision} /></main>
      <nav className="bottom" id="nav" aria-label="Navigasi utama">
        {nav.filter(([page]) => !(isCashier() && ownerOnly.includes(page))).map(([page, label]) => <button key={page} className={state.page === page ? 'active' : ''} aria-current={state.page === page ? 'page' : undefined} onClick={() => go(page)}>
          <span className="ico"><Icon name={page} /></span>{label}</button>)}
      </nav>
    </div>
    <div className={`modalback${modal.open ? ' show' : ''}${modal.qtyMode ? ' qty-mode' : ''}`} id="modalback" aria-hidden={!modal.open}
      onClick={e => { if (e.target === e.currentTarget) closeModal(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabIndex={-1}>
        <div className="modalhead"><h3 id="modalTitle">{modal.title}</h3><button type="button" className="close" onClick={closeModal} aria-label="Tutup dialog">✕</button></div>
        <div id="modalBody" key={modal.key}>{modal.body}</div>
      </section>
    </div>
    <div className={`toast${note.visible ? ' show' : ''}`} id="toast" role="status" aria-live="polite">{note.message}</div>
    <input id="productImportFile" type="file" accept=".csv,text/csv" hidden onChange={e => importProductsFile(e.target)} />
    <input id="backupImportFile" type="file" accept=".json,application/json" hidden onChange={e => restoreBackupFile(e.target)} />
  </>;
}
