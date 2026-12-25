import { money, sameId } from '../calc';
import { persistDrafts, state } from '../store';
import { go, showDrafts, toast, ui } from '../ui';
import { Empty, Head, Note, Section } from '../components/common';
import type { Draft, Id } from '../types';

function resume(id: Id) {
  const d = state.cartDrafts.find(x => x.id === id);
  if (!d) return toast('Draft tidak ditemukan');
  if (!d.customer || !String(d.customer).trim()) return toast('Draft lama belum memiliki nama pelanggan. Buka lalu simpan ulang dengan nama pelanggan.');
  if (state.cart.length && !confirm('Keranjang saat ini akan diganti dengan draft yang dipilih. Lanjutkan?')) return;
  state.cart = d.items.map(x => ({ ...x })); state.cartDraftId = d.id;
  go('pos'); toast('Draft ' + d.customer + ' dibuka untuk direvisi');
}

/** Apply a change to both draft lists, rolling back if storage fails. */
function move(change: () => void, failure: string) {
  const active = state.cartDrafts.map(x => ({ ...x })), removed = state.deletedDrafts.map(x => ({ ...x }));
  change();
  if (persistDrafts()) return true;
  state.cartDrafts = active; state.deletedDrafts = removed;
  toast(failure);
  return false;
}

function remove(id: Id) {
  const d = state.cartDrafts.find(x => sameId(x.id, id));
  if (!d || !confirm('Pindahkan draft ' + (d.customer || 'pelanggan ini') + ' ke histori terhapus? Draft masih bisa dipulihkan.')) return;
  const ok = move(() => {
    state.cartDrafts = state.cartDrafts.filter(x => !sameId(x.id, id));
    state.deletedDrafts = state.deletedDrafts.filter(x => !sameId(x.id, id));
    state.deletedDrafts.unshift({ ...d, deletedAt: new Date().toISOString() });
  }, 'Gagal memindahkan draft. Data tetap dipertahankan.');
  if (ok) { showDrafts(); toast('Draft dipindahkan ke histori. Bisa dipulihkan kapan saja.'); }
}

function restore(id: Id) {
  const d = state.deletedDrafts.find(x => sameId(x.id, id));
  if (!d) return toast('Draft histori tidak ditemukan');
  const ok = move(() => {
    const restored: Draft = { ...d, restoredAt: new Date().toISOString() };
    delete restored.deletedAt;
    state.cartDrafts.unshift(restored);
    state.deletedDrafts = state.deletedDrafts.filter(x => !sameId(x.id, id));
  }, 'Gagal memulihkan draft. Data tetap dipertahankan.');
  if (ok) { showDrafts(); toast('Draft berhasil dipulihkan ke daftar aktif.'); }
}

function Card({ d, trashed }: { d: Draft; trashed?: boolean }) {
  return <article className={trashed ? 'card draft-trash-card' : 'card'} style={{ marginBottom: 10 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
      <div style={{ minWidth: 0 }}>
        <b style={{ fontSize: 15 }}>{d.customer || 'Nama belum tersedia'}</b>
        <div className="tool-note">{d.id}{!trashed && ' · ' + new Date(d.updatedAt || d.date || d.createdAt || Date.now()).toLocaleString('id-ID')}</div>
        <div className="tool-note">{Number(d.qty || 0)} item · {Number(d.items?.length || 0)} jenis produk{!trashed && ` · Kasir: ${d.cashier || 'Admin'}`}</div>
        {trashed && <div className="tool-note">Dihapus: {new Date(d.deletedAt || Date.now()).toLocaleString('id-ID')}</div>}
        {d.note && <div className="tool-note">Catatan: {d.note}</div>}
      </div>
      <strong style={{ whiteSpace: 'nowrap' }}>{money(d.total)}</strong>
    </div>
    {trashed
      ? <div className="draft-history-actions"><button className="primary" onClick={() => restore(d.id)}>↶ Pulihkan draft</button></div>
      : <div className="draft-actions" style={{ marginTop: 12 }}>
          <button onClick={() => resume(d.id)}>Lanjut revisi</button>
          <button onClick={() => remove(d.id)} style={{ color: '#b44' }}>Hapus</button>
        </div>}
  </article>;
}

export function Drafts() {
  const history = ui.draftsHistory;
  const time = (v?: string) => new Date(v || 0).getTime();
  const active = [...state.cartDrafts].sort((a, b) => time(b.updatedAt || b.date) - time(a.updatedAt || a.date));
  const removed = [...state.deletedDrafts].sort((a, b) => time(b.deletedAt) - time(a.deletedAt));
  return <>
    <Head><span className="pill">{active.length} aktif · {removed.length} histori</span></Head>
    <div className="card dark"><label>Total nilai draft aktif · bukan omzet</label>
      <div className="amount">{money(active.reduce((n, d) => n + Number(d.total || 0), 0))}</div>
      <div className="sub">Nilai pesanan yang masih menunggu revisi atau checkout</div></div>
    <div className="tabs">
      <button className={!history ? 'active' : ''} onClick={() => showDrafts(false)}>Draft aktif ({active.length})</button>
      <button className={history ? 'active' : ''} onClick={() => showDrafts(true)}>Histori terhapus ({removed.length})</button>
    </div>
    <Section title={history ? 'Histori draft terhapus' : 'Daftar draft pelanggan'}>
      <Note>{history ? 'Pilih pulihkan jika terhapus tidak sengaja' : 'Terbaru diperbarui di urutan atas'}</Note></Section>
    {history
      ? removed.length ? removed.map(d => <Card key={d.id} d={d} trashed />) : <Empty>Belum ada draft yang dihapus.</Empty>
      : active.length ? active.map(d => <Card key={d.id} d={d} />) : <Empty>Belum ada draft aktif. Simpan keranjang dari halaman Kasir untuk menampilkannya di sini.</Empty>}
    <p className="tool-note">Draft yang dihapus tidak langsung hilang. Draft dipindahkan ke histori dan dapat dipulihkan kapan saja. Draft tidak mengurangi stok dan tidak masuk omzet sampai transaksi selesai. Data masih tersimpan lokal di perangkat/browser; lakukan backup berkala.</p>
  </>;
}
