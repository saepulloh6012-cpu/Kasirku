import { useState } from 'react';
import { collected, subtotal, money, outstanding, qtyText } from '../calc';
import { cashierName, state, storeName } from '../store';
import { closeModal, go, openModal } from '../ui';
import { Empty, Field, Section } from '../components/common';
import { escposData, isAndroid, rawbtUrl } from '../escpos';
import { printBluetooth } from '../bluetooth';
import { isIOS, shareReceipt } from '../ios-print';
import { paperWidth, printReceipt, setPaperWidth } from '../print';
import { WhatsAppSend } from '../whatsapp';
import type { Sale } from '../types';

export function PaperSelect() {
  const [paper, setPaper] = useState(paperWidth);
  return <div data-new>
    <Field label="Kertas printer thermal"><select id="paperWidth" value={paper}
      onChange={e => { setPaperWidth(e.target.value); setPaper(paperWidth()); }}>
      <option value="58">58 mm</option><option value="80">80 mm</option></select></Field>
  </div>;
}

export function receipt(s: Sale) {
  openModal('Transaksi berhasil', <>
    <div className="receipt">
      <h3>{storeName()}</h3>
      <div style={{ textAlign: 'center' }}>{s.cashier || cashierName()} · {new Date(s.date).toLocaleString('id-ID')}<br />Bukti transaksi · {s.id}</div>
      <hr />
      {s.items.map((i, n) => <div className="rline" key={n}><span>{i.name} × {qtyText(i.qty, i.unit)}</span><b>{money(subtotal(i))}</b></div>)}
      <hr />
      <div className="rline"><b>Total</b><b>{money(s.total)}</b></div>
      <div className="rline"><span>{s.method}</span><span>{money(s.paid)}</span></div>
      {(s.change ?? 0) > 0 ? <>
        <div className="rline"><span>Uang diterima</span><b>{money(s.cashTendered)}</b></div>
        <div className="rline"><span>Kembalian</span><b>{money(s.change)}</b></div>
      </> : s.paid < s.total ? <div className="rline"><span>Sisa piutang</span><b>{money(outstanding(s))}</b></div> : null}
      <hr />
      <div style={{ textAlign: 'center' }}>Terima kasih telah berbelanja</div>
    </div>
    {isIOS() && <div data-new>
      <button id="iosPrint" className="primary" style={{ width: '100%', marginTop: 13 }} onClick={() => ('bluetooth' in navigator ? printBluetooth(escposData(s)) : shareReceipt(s))}>Print</button>
      <small style={{ display: 'block', textAlign: 'center', fontSize: 11, marginTop: 8, color: 'var(--muted)' }}>{'bluetooth' in navigator ? 'Cetak langsung ke printer Bluetooth' : 'Cetak langsung: buka di browser Bluefy. Di sini lewat menu Bagikan.'}</small>
    </div>}
    {isAndroid() && <>
      <button id="directPrint" className="primary" style={{ width: '100%', marginTop: 13 }} onClick={() => printBluetooth(escposData(s))}>Print</button>
      <a id="rawbtPrint" href="#" style={{ display: 'block', textAlign: 'center', fontSize: 11, marginTop: 8, color: 'var(--muted)' }}
        onClick={e => { e.currentTarget.href = rawbtUrl(s); }}>Printer tidak muncul? Print lewat RawBT</a>
    </>}
    <WhatsAppSend s={s} />
    <button className="primary" style={{ width: '100%', marginTop: 13 }} onClick={() => { closeModal(); go('home'); }}>Selesai</button>
    <button className="secondary" style={{ width: '100%', marginTop: 8 }} onClick={printReceipt}>Cetak / Simpan PDF</button>
    <PaperSelect />
  </>);
}

const Row = ({ label, value }: { label: string; value: string }) =>
  <div className="totalrow"><span>{label}</span><strong>{value}</strong></div>;

export function showSaleDetail(id: string) {
  const s = state.sales.find(x => x.id === id);
  if (!s) return;
  const items = s.items || [], payments = s.payments || [];
  openModal('Detail transaksi', <>
    <div className="totalbox">
      <Row label="No. transaksi" value={s.id} />
      <Row label="Tanggal" value={new Date(s.date).toLocaleString('id-ID')} />
      <Row label="Pelanggan" value={s.customer || 'Pelanggan umum'} />
      <Row label="Status" value={outstanding(s) > 0 ? 'Belum lunas' : 'Lunas'} />
    </div>
    <Section title="Item transaksi" />
    {items.length ? items.map((i, n) => <div className="listrow" key={n}>
      <div className="grow"><b>{i.name} × {qtyText(Number(i.qty || 0), i.unit)}</b><small>{money(i.price)} / unit</small></div>
      <strong>{money(subtotal(i))}</strong>
    </div>) : <Empty>Tidak ada detail item.</Empty>}
    <div className="totalbox">
      <Row label="Total" value={money(s.total)} />
      <Row label="Dibayar" value={money(collected(s))} />
      <Row label="Sisa tagihan" value={money(outstanding(s))} />
      <Row label="Metode awal" value={s.method || '—'} />
      {payments.length > 0 && <>
        <Section title="Pembayaran lanjutan" />
        {payments.map((p, n) => <Row key={n} label={`${new Date(p.date).toLocaleString('id-ID')} · ${p.method || 'Pembayaran'}`} value={money(p.amount)} />)}
      </>}
    </div>
    <button className="primary" style={{ width: '100%', marginTop: 12 }} onClick={() => { closeModal(); receipt(s); }}>Lihat / cetak struk</button>
  </>);
}
