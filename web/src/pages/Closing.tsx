import { useState } from 'react';
import { money } from '../calc';
import { takings } from '../reports';
import { cashierName, state } from '../store';
import { cashierLogin } from '../role';
import { repaint, toast } from '../ui';
import { Empty, Field, Section } from '../components/common';

const KEY = 'pos_closings'; // kept on this device
interface Closing { date: string; cashier: string; opening: number; expected: number; counted: number }
const history = (): Closing[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

export function Closing() {
  const t = takings(state.sales, new Date().toDateString(), cashierLogin());
  const [opening, setOpening] = useState('0');
  const [counted, setCounted] = useState('');
  const expected = Number(opening || 0) + t.cash, gap = Number(counted || 0) - expected;
  function save() {
    if (counted === '' || !(Number(counted) >= 0) || !(Number(opening || 0) >= 0)) return toast('Isi uang di laci dengan benar');
    const row = { date: new Date().toISOString(), cashier: cashierName(), opening: Number(opening || 0), expected, counted: Number(counted) };
    try { localStorage.setItem(KEY, JSON.stringify([row, ...history()].slice(0, 60))); } catch { return toast('Gagal menyimpan tutup kas'); }
    setCounted(''); repaint(); toast('Tutup kas tersimpan');
  }
  const past = history();
  return <>
    <div className="card dark"><label>Uang diterima hari ini</label><div className="amount">{money(t.total)}</div><div className="sub">{t.count} transaksi · {cashierLogin() || 'semua kasir'}</div></div>
    <Section title="Per metode pembayaran" />
    {t.byMethod.length ? t.byMethod.map(([m, n]) => <div className="totalrow" key={m}><span>{m}</span><strong>{money(n)}</strong></div>) : <Empty>Belum ada pembayaran hari ini.</Empty>}
    <Section title="Hitung laci kasir" />
    <Field label="Modal awal di laci"><input id="closingOpening" type="number" min={0} inputMode="numeric" value={opening} onChange={e => setOpening(e.target.value)} /></Field>
    <Field label="Uang tunai yang dihitung"><input id="closingCounted" type="number" min={0} inputMode="numeric" value={counted} onChange={e => setCounted(e.target.value)} /></Field>
    <div className="totalbox">
      <div className="totalrow"><span>Seharusnya di laci</span><strong id="closingExpected">{money(expected)}</strong></div>
      {counted !== '' && <div className="totalrow"><span>{gap < 0 ? 'Kurang' : gap > 0 ? 'Lebih' : 'Selisih'}</span><strong id="closingGap">{money(Math.abs(gap))}</strong></div>}
    </div>
    <button className="primary" style={{ width: '100%', marginTop: 10 }} onClick={save}>Simpan tutup kas</button>
    <Section title="Riwayat tutup kas di perangkat ini" />
    {past.length ? past.slice(0, 10).map(x => <div className="listrow" key={x.date}>
      <div className="grow"><b>{new Date(x.date).toLocaleString('id-ID')}</b><small>{x.cashier} · seharusnya {money(x.expected)}</small></div>
      <div className="right">{money(x.counted)}<br /><span className={`badge ${x.counted !== x.expected ? 'warn' : ''}`}>{x.counted === x.expected ? 'Pas' : `${x.counted < x.expected ? '−' : '+'}${money(Math.abs(x.counted - x.expected))}`}</span></div>
    </div>) : <Empty>Belum ada tutup kas.</Empty>}
  </>;
}
