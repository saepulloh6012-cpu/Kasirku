import { contacts, customerKey, editContact } from '../whatsapp';
import { PaperSelect } from '../modals/Sale';
import { isIOS } from '../ios-print';
import { canBluetooth, connectPrinter, printerConnected } from '../bluetooth';
import { useState } from 'react';
import { money, outstanding } from '../calc';
import { cashierName, state, storeName } from '../store';
import { go, openModal, repaint, toast } from '../ui';
import { exportBackup, exportProductsCSV, downloadProductTemplate, resetAllData, addDemoProducts } from '../data';
import { Empty, Field, Head, Note, Section, VirtualList } from '../components/common';
import { ReceivableRow } from '../components/rows';
import { Icon, type IconName } from '../components/Icon';
import { CashierAccounts } from './CashierAccounts';
import { hasServer, isCashier, ownerOnly } from '../role';
import type { PageKey } from '../types';

export function Receivables() {
  const rows = state.sales.filter(s => outstanding(s) > 0);
  const count = rows.length.toLocaleString('id-ID');
  return <>
    <div className="card dark"><label>Total piutang belum lunas</label><div className="amount">{money(rows.reduce((n, s) => n + outstanding(s), 0))}</div>
      <div className="sub">{count} transaksi memiliki sisa tagihan</div></div>
    <Section title="Daftar tagihan"><Note>{count} pelanggan/transaksi</Note></Section>
    <VirtualList id="receivableList" items={rows} empty="Tidak ada piutang. Semua transaksi sudah lunas." row={s => <ReceivableRow s={s} />} />
  </>;
}

export function Customers() {
  const map = new Map<string, { name: string; count: number; total: number; due: number; last: string }>();
  for (const s of state.sales) {
    const name = String(s.customer || 'Pelanggan umum').trim() || 'Pelanggan umum', key = name.toLocaleLowerCase('id-ID');
    const x = map.get(key) ?? { name, count: 0, total: 0, due: 0, last: s.date };
    x.count++; x.total += Number(s.total || 0); x.due += outstanding(s);
    if (new Date(s.date) > new Date(x.last)) x.last = s.date;
    map.set(key, x);
  }
  const book = contacts();
  for (const [key, c] of Object.entries(book)) if (!map.has(key)) map.set(key, { name: c.name, count: 0, total: 0, due: 0, last: '' });
  const rows = [...map.values()].sort((a, b) => b.total - a.total);
  return <>
    <div className="card dark"><label>Pelanggan tercatat dari transaksi</label><div className="amount">{rows.length.toLocaleString('id-ID')}</div>
      <div className="sub">Ringkasan otomatis dari riwayat penjualan</div></div>
    <div data-new><button id="addContact" className="primary" style={{ width: '100%' }} onClick={() => editContact()}>+ Tambah pelanggan</button></div>
    <Section title="Daftar pelanggan"><small>{rows.length} nama</small></Section>
    {rows.length ? rows.map(x => <div className={`listrow${x.name === 'Pelanggan umum' ? '' : ' contact'}`} key={x.name} onClick={() => x.name !== 'Pelanggan umum' && editContact(x.name)}>
      <div className="picon">👤</div>
      <div className="grow"><b>{x.name}</b><small>{x.count} transaksi{x.last && ` · Terakhir ${new Date(x.last).toLocaleDateString('id-ID')}`}</small>
        {x.name !== 'Pelanggan umum' && <small data-new className="wa-num">{book[customerKey(x.name)]?.phone || '+ No. WhatsApp'}</small>}</div>
      <div className="right">{money(x.total)}<br /><span className={`badge ${x.due > 0 ? 'warn' : ''}`}>Piutang {money(x.due)}</span></div>
    </div>) : <Empty>Belum ada data pelanggan. Nama pelanggan akan muncul dari transaksi kasir.</Empty>}
    <p className="tool-note">Daftar ini dirangkum dari transaksi tersimpan; belum merupakan master pelanggan terpisah.</p>
  </>;
}

const tiles: [PageKey, IconName, string, string][] = [
  ['drafts', 'receipt', 'Draft transaksi', 'Lanjutkan dan revisi pesanan tersimpan'],
  ['history', 'receipt', 'Riwayat transaksi', 'Telusuri detail dan status penjualan'],
  ['purchases', 'inbox', 'Stok masuk', 'Catat penerimaan barang dari supplier'],
  ['closing', 'wallet', 'Tutup kas', 'Rekap uang hari ini dan hitung laci'],
  ['customers', 'users', 'Pelanggan', 'Kelola profil dan histori pelanggan'],
  ['receivables', 'wallet', 'Piutang', 'Pantau tagihan, cicilan, dan sisa pembayaran'],
  ['settings', 'settings', 'Pengaturan toko', 'Profil toko, kasir, dan preferensi'],
];

export function Menu() {
  return <>
    <div className="menu-heading">Operasional &amp; pengelolaan</div>
    <div className="menu-grid">{tiles.filter(([page]) => !(isCashier() && ownerOnly.includes(page))).map(([page, icon, title, text]) =>
      <button key={page} data-new={page === 'closing' ? true : undefined} className="menu-tile" onClick={() => go(page)}>
        <span className="menu-arrow"><Icon name="arrow" /></span><span className="menu-symbol"><Icon name={icon} /></span>
        <span className="menu-copy"><b>{title}</b><small>{text}</small></span>
      </button>)}</div>
    {!isCashier() && <>
    <div className="menu-heading">Akun &amp; preferensi</div>
    <button className="listrow" style={{ width: '100%', border: 0, background: '#fff', textAlign: 'left' }} onClick={() => go('settings')}>
      <span className="menu-symbol" style={{ width: 40, height: 40, borderRadius: 13 }}><Icon name="settings" /></span>
      <span className="grow"><b>Pengaturan toko</b><small>Kelola informasi dan preferensi perangkat</small></span>
      <span className="menu-arrow"><Icon name="arrow" /></span>
    </button>
    </>}
  </>;
}

function ResetConfirm() {
  const [text, setText] = useState('');
  return <>
    <p style={{ fontSize: 12, color: 'var(--muted)' }}>Tindakan ini menghapus semua produk, transaksi, dan data lokal POS pada perangkat ini. Unduh backup sebelum melanjutkan.</p>
    <Field label="Ketik RESET untuk konfirmasi"><input id="resetConfirm" placeholder="RESET" autoComplete="off" value={text} onChange={e => setText(e.target.value)} /></Field>
    <button className="tool-btn danger-lite" style={{ width: '100%', padding: 12 }}
      onClick={() => (text.trim() !== 'RESET' ? toast('Ketik RESET dengan benar') : resetAllData())}>Hapus seluruh data</button>
  </>;
}

function PrinterSetting() {
  const [ready, setReady] = useState(printerConnected);
  return <div data-new>
    <Section title="Printer Bluetooth" />
    <button id="connectPrinter" className="tool-btn primary-lite" style={{ width: '100%' }}
      onClick={async () => { await connectPrinter(); setReady(printerConnected()); }}>
      {ready ? '✓ Printer tersambung · ganti/cek lagi' : 'Hubungkan printer'}</button>
    <p className="tool-note">{isIOS() && !canBluetooth()
      ? 'iPhone/iPad: Safari tidak bisa mencetak Bluetooth langsung. Pasang aplikasi Bluefy, buka alamat Kasirku di sana, lalu hubungkan printer BLE. Data Bluefy terpisah dari Safari: unduh backup di sini, pulihkan di Bluefy.'
      : 'Nyalakan printer, lalu hubungkan sebelum berjualan. Setelah aplikasi ditutup atau dimuat ulang, hubungkan lagi.'}</p>
  </div>;
}

export function Settings() {
  const [store, setStore] = useState(storeName);
  const [cashier, setCashier] = useState(cashierName);
  function save() {
    localStorage.setItem('pos_store', store);
    localStorage.setItem('pos_cashier', cashier);
    repaint();
    toast('Pengaturan disimpan');
  }
  return <div className="settings">
    <div className="pref-title" data-new>Profil toko</div>
    <div className="pref">
    <Field label="Nama toko"><input id="storeName" value={store} onChange={e => setStore(e.target.value)} /></Field>
    <Field label="Nama kasir"><input id="cashier" value={cashier} onChange={e => setCashier(e.target.value)} /></Field>
    <Field label="Mata uang"><select disabled><option>IDR — Rupiah</option></select></Field>
    <button className="primary" style={{ width: '100%' }} onClick={save}>Simpan pengaturan</button>
    </div>
    <Head />
    {hasServer() && <div className="pref"><CashierAccounts /></div>}
    <div className="pref"><PrinterSetting /><div data-new><PaperSelect /></div></div>
    <Section title="Backup & pemulihan data" />
    <div className="pref rows">
    <div className="data-tools">
      <button className="tool-btn primary-lite" onClick={exportBackup}>↓ Backup semua data</button>
      <button className="tool-btn" onClick={() => document.getElementById('backupImportFile')!.click()}>↑ Pulihkan backup</button>
    </div>
    <div className="data-tools">
      <button className="tool-btn" onClick={exportProductsCSV}>Ekspor master produk</button>
      <button className="tool-btn" onClick={downloadProductTemplate}>Template produk</button>
    </div>
    <div className="data-tools"><button className="tool-btn" onClick={addDemoProducts}>Tambah data contoh</button></div>
    </div>
    <Section title="Zona reset" />
    <div className="pref rows danger">
    <p className="tool-note">Reset akan menghapus seluruh produk dan riwayat transaksi dari perangkat ini. Unduh backup terlebih dahulu.</p>
    <button className="tool-btn danger-lite" style={{ width: '100%' }} onClick={() => openModal('Reset seluruh data', <ResetConfirm />)}>Reset seluruh data perangkat</button>
    </div>
    <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 14 }}>Data disimpan lokal di browser/perangkat ini, bukan tersinkron otomatis antarperangkat. Backup JSON dapat dipindahkan ke perangkat lain; lakukan backup manual secara rutin. Backup cloud otomatis belum tersedia. Untuk operasi multi-kasir dan ratusan ribu data, gunakan server database, autentikasi, audit log, serta backup otomatis terjadwal; fitur lokal ini bukan pengganti layanan cloud.</p>
  </div>;
}
