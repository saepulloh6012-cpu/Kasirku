import { useEffect, useState } from 'react';
import { toast } from '../ui';
import { Field, Section } from '../components/common';

/** Owner screen for cashier logins; only shown when the app runs with its server. */
export function CashierAccounts() {
  const [list, setList] = useState<string[]>([]);
  const [allowed, setAllowed] = useState(true);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  async function load() {
    try {
      const res = await fetch('/api/cashiers', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setList(data.cashiers); setAllowed(data.allowed);
    } catch { toast('Server belum terhubung'); }
  }
  useEffect(() => { load(); }, []);
  async function add() {
    try {
      const res = await fetch('/api/cashiers', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: name.trim().toLowerCase(), password }) });
      if (res.status === 409) return toast('Nama pengguna sudah dipakai');
      if (res.status === 422) return toast('Nama 3–32 huruf kecil/angka, sandi minimal 8');
      if (!res.ok) return toast('Gagal menambah kasir');
      setName(''); setPassword(''); await load(); toast('Akun kasir dibuat');
    } catch { toast('Server belum terhubung'); }
  }
  async function remove(user: string) {
    if (!confirm(`Hapus akun kasir ${user}?`)) return;
    try {
      const res = await fetch('/api/cashiers/' + encodeURIComponent(user), { method: 'DELETE' });
      await load(); toast(res.ok ? 'Akun kasir dihapus' : 'Gagal menghapus kasir');
    } catch { toast('Server belum terhubung'); }
  }
  return <div data-new>
    <Section title="Akun kasir (Pro)" />
    <p className="tool-note">Kasir bisa berjualan dan menerima piutang, tetapi tidak bisa mengubah produk, stok masuk, atau transaksi lama.</p>
    {list.map(u => <div className="listrow" key={u}><div className="grow"><b>{u}</b></div><button className="secondary" onClick={() => remove(u)}>Hapus</button></div>)}
    {allowed ? <>
      <Field label="Nama pengguna kasir"><input id="cashierUser" autoCapitalize="none" autoComplete="off" value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Kata sandi (min. 8)"><input id="cashierPass" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
      <button id="addCashier" className="secondary" style={{ width: '100%' }} onClick={add}>Tambah akun kasir</button>
    </> : <p className="badge warn">Tersedia di paket Pro.</p>}
  </div>;
}
