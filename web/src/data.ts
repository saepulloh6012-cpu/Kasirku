import { contacts, contactsKey, saveContacts } from './whatsapp';
// CSV and backup import/export, and full reset. File formats are unchanged.
import { collected, levelsText, outstanding, parseLevels, saleProfit, UNITS, validQty } from './calc';
import { cashierName, demoProducts, invalidateSearch, persistDrafts, state, storeName } from './store';
import { closeModal, go, show, toast } from './ui';
import { persist } from './actions';
import type { Product } from './types';
import type { ProductStat } from './reports';

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Quote a cell, neutralising spreadsheet formulas in text values. */
function csvCell(v: unknown, keepNumbers = false) {
  let x = String(v ?? '');
  if (!(keepNumbers && typeof v === 'number') && /^[\s]*[=+@\-]/.test(x)) x = "'" + x;
  return '"' + x.replace(/"/g, '""') + '"';
}
const csv = (rows: unknown[][], keepNumbers = false) =>
  '\uFEFF' + rows.map(r => r.map(v => csvCell(v, keepNumbers)).join(',')).join('\r\n');
const CSV = 'text/csv;charset=utf-8';
const HEADER = ['sku', 'nama', 'kategori', 'harga_modal', 'harga_jual', 'stok'];

export function exportSales() {
  download('laporan-penjualan.csv', csv([
    ['ID', 'Tanggal', 'Pelanggan', 'Penjualan', 'Pendapatan diterima', 'Keuntungan kotor', 'Sisa piutang', 'Metode'],
    ...state.sales.map(s => [s.id, s.date, s.customer || 'Pelanggan umum', s.total, collected(s), saleProfit(s), outstanding(s), s.method]),
  ], true), CSV);
}
export function exportProductStats(rows: ProductStat[]) {
  download('laporan-per-produk.csv', csv([['Produk', 'Terjual', 'Satuan', 'Omzet', 'Laba kotor'],
    ...rows.map(x => [x.name, x.qty, x.unit || 'pcs', x.revenue, x.profit])], true), CSV);
}
export function downloadProductTemplate() {
  download('template-master-produk.csv', csv([HEADER, ['SKU-001', 'Contoh Produk', 'Makanan', 5000, 7500, 10]]), CSV);
  toast('Template CSV diunduh');
}
export function exportProductsCSV() {
  // Extra columns only when used, so the file of a plain catalogue keeps the original six.
  const units = state.products.some(p => p.unit), levels = state.products.some(p => p.levels?.length), extra = state.products.some(p => p.brand || p.rack || p.note), unlimited = state.products.some(p => p.unlimited);
  download('master-produk.csv', csv([
    [...HEADER, ...(units ? ['satuan'] : []), ...(levels ? ['level_harga'] : []), ...(unlimited ? ['stok_tak_terbatas'] : []), ...(extra ? ['merek', 'rak', 'keterangan'] : [])],
    ...state.products.map(p => [p.sku, p.name, p.cat, p.cost, p.price, p.stock,
      ...(units ? [p.unit || ''] : []), ...(levels ? [levelsText(p.levels)] : []), ...(unlimited ? [p.unlimited ? 'ya' : 'tidak'] : []), ...(extra ? [p.brand || '', p.rack || '', p.note || ''] : [])]),
  ]), CSV);
  toast('Master produk diekspor');
}

/** Columns of the shop's own master data, as exported from its spreadsheet. */
const MASTER: Record<string, string> = { kode_item: 'sku', nama_item: 'nama', jenis: 'kategori', harga_pokok: 'harga_modal' };
const UNIT_ALIAS: Record<string, string> = { pcs: '', packs: 'pack', pak: 'pack', dos: 'dus' };

/** "9.000,00" and "9,000.00" both mean nine thousand. */
function masterNumber(text: string) {
  let s = text.replace(/rp|\s/gi, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else s = s.replace(/,(?=\d{3}(\D|$))/g, '');
  return String(Number(s));
}

function parseCSV(text: string) {
  // Spreadsheets set to Indonesian separate columns with a semicolon.
  const first = text.slice(0, text.indexOf('\n') >>> 0);
  const sep = first.split(';').length > first.split(',').length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell.length || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(r => r.some(v => String(v).trim()));
}

/** Read the chosen file, then clear the input so the same file can be picked again. */
function readFile(input: HTMLInputElement, maxMb: number, tooBig: string, unreadable: string, handle: (text: string) => void, failed: string) {
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > maxMb * 1024 * 1024) { toast(tooBig); input.value = ''; return; }
  const reader = new FileReader();
  reader.onload = () => {
    try { handle(String(reader.result || '')); }
    catch (e) { toast((e as Error).message || failed); }
    finally { input.value = ''; }
  };
  reader.onerror = () => { toast(unreadable); input.value = ''; };
  reader.readAsText(file);
}

export function importProductsFile(input: HTMLInputElement) {
  readFile(input, 25, 'File terlalu besar. Maksimal 25 MB per impor.', 'File tidak dapat dibaca', raw => {
    const rows = parseCSV(raw.replace(/^\uFEFF/, ''));
    if (rows.length < 2) throw Error('File kosong atau hanya berisi header');
    const headers = rows.shift()!.map(x => x.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    const master = headers.includes('kode_item');
    if (master) headers.forEach((h, i) => { headers[i] = MASTER[h] ?? h; });
    if (new Set(headers).size !== headers.length) throw Error('Header CSV duplikat. Periksa template.');
    const idx = (k: string) => headers.indexOf(k);
    if (['sku', 'nama', 'harga_jual'].some(k => idx(k) < 0)) throw Error('Header wajib: sku,nama,harga_jual');
    const next = state.products.slice();
    const bySku = new Map(next.map((p, i) => [String(p.sku || '').trim().toLowerCase(), i]));
    let added = 0, updated = 0, skipped = 0;
    const seen = new Set<string>();
    rows.forEach((r, n) => {
      // Drop the apostrophe that csvCell puts before formula-like text on export.
      const raw = (k: string) => (idx(k) < 0 ? '' : String(r[idx(k)] ?? '').trim().replace(/^'(?=\s*[=+@\-])/, ''));
      const get = (k: string) => {
        const v = raw(k);
        if (!master || !v) return v;
        if (k === 'satuan') return UNIT_ALIAS[v.toLowerCase()] ?? v;
        return k === 'harga_jual' || k === 'harga_modal' || k === 'stok' ? masterNumber(v) : v;
      };
      const sku = get('sku'), name = get('nama'), price = Number(get('harga_jual'));
      const key = sku.toLowerCase(), at = bySku.get(key), old = at === undefined ? undefined : next[at];
      // A missing column or empty cell keeps what an existing product already has.
      const cost = get('harga_modal') === '' ? old?.cost ?? 0 : Number(get('harga_modal'));
      const stock = get('stok') === '' ? old?.stock ?? 0 : Number(get('stok'));
      const cat = get('kategori') || old?.cat || 'Lainnya';
      if (!sku || !name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(cost) || cost < 0 || !validQty(stock, get('satuan').toLowerCase() || old?.unit) || stock < 0 || seen.has(key)) { skipped++; return; }
      seen.add(key);
      const item: Product = { id: at !== undefined ? next[at].id : window.crypto?.randomUUID?.() || 'IMP-' + Date.now().toString(36) + '-' + n, sku, name, cat, price, cost, stock };
      const unit = get('satuan').toLowerCase();
      if (unit && UNITS.includes(unit)) item.unit = unit;
      else if (master && raw('satuan')) item.unit = undefined;
      for (const [column, field] of [['merek', 'brand'], ['rak', 'rack'], ['keterangan', 'note']] as const) {
        if (get(column)) item[field] = get(column);
      }
      const parsed = parseLevels(get('level_harga'));
      if (parsed?.length) item.levels = parsed;
      const unlimited = get('stok_tak_terbatas').toLowerCase();
      if (unlimited === 'ya') item.unlimited = true; else if (unlimited === 'tidak') item.unlimited = false;
      // Master toko tanpa data stok: barang BARU langsung bisa dijual. Barang lama tidak diubah.
      else if (master && !old && get('stok') === '') item.unlimited = true;
      if (at !== undefined) { next[at] = { ...next[at], ...item }; updated++; }
      else { bySku.set(key, next.length); next.push(item); added++; }
    });
    if (!added && !updated) throw Error('Tidak ada baris valid. Periksa SKU, nama, harga jual, harga modal, dan stok.');
    const n = (x: number) => x.toLocaleString('id-ID');
    if (!confirm(`Pratinjau import\n\n${n(added)} produk baru\n${n(updated)} produk diperbarui\n${n(skipped)} baris dilewati${master ? ` (data kosong, ganda, atau harga jual 0)\n${n(next.filter(p => seen.has(String(p.sku).toLowerCase()) && p.price < p.cost).length)} harga jual di bawah modal` : ''}\n\nLanjutkan? SKU yang sama akan diperbarui.`)) return;
    const old = state.products;
    state.products = next;
    if (!persist()) { state.products = old; throw Error('Gagal menyimpan. Data lama dipertahankan. Ekspor backup atau kosongkan ruang.'); }
    show('products'); toast(`Import selesai: ${added} baru, ${updated} diperbarui, ${skipped} dilewati`);
  }, 'Gagal membaca file');
}

/** Adds sample products that are not there yet; existing data is left alone. */
export function addDemoProducts() {
  const missing = demoProducts().filter(d => !state.products.some(p => String(p.id) === String(d.id) || String(p.sku).toLowerCase() === d.sku.toLowerCase()));
  if (!missing.length) return toast('Data contoh sudah ada');
  const old = state.products;
  state.products = [...missing, ...old];
  if (!persist()) { state.products = old; return; }
  toast(`${missing.length} produk contoh ditambahkan`);
}

export function exportBackup() {
  const { products, sales, purchaseHistory, cartDrafts, deletedDrafts } = state;
  const data = { format: 'POS-MOBILE-BACKUP', version: 5, products, sales, purchaseHistory, cartDrafts, deletedDrafts,
    settings: { store: storeName(), cashier: cashierName() }, ...(Object.keys(contacts()).length ? { customers: contacts() } : {}), exportedAt: new Date().toISOString() };
  download('pos-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data), 'application/json');
  toast('Backup lengkap berhasil dibuat');
}

const snapshot = () => {
  const { products, sales, purchaseHistory, cartDrafts, deletedDrafts } = state;
  return { products, sales, purchaseHistory, cartDrafts, deletedDrafts };
};
const validId = (v: unknown) => /^[A-Za-z0-9_-]{1,128}$/.test(String(v ?? ''));

export function restoreBackupFile(input: HTMLInputElement) {
  readFile(input, 100, 'File backup terlalu besar untuk dipulihkan di browser ini.', 'File backup tidak dapat dibaca', raw => {
    const data = JSON.parse(raw);
    if (data.format !== 'POS-MOBILE-BACKUP' || ![1, 2, 3, 4, 5].includes(Number(data.version)) || !Array.isArray(data.products) || !Array.isArray(data.sales))
      throw Error('Format atau versi backup tidak dikenali.');
    const badProduct = (p: any) => !p || !validId(p.id) || !p.sku || !p.name || !Number.isFinite(Number(p.price)) || Number(p.price) <= 0 || !Number.isFinite(Number(p.cost)) || Number(p.cost) < 0 || !validQty(Number(p.stock), p.unit) || Number(p.stock) < 0;
    const badItem = (i: any) => !i || !Number.isFinite(Number(i.qty)) || Number(i.qty) <= 0 || !Number.isFinite(Number(i.price)) || Number(i.price) < 0;
    const badSale = (s: any) => !s || !validId(s.id) || !Array.isArray(s.items) || !Number.isFinite(Number(s.total)) || Number(s.total) < 0 || s.items.some(badItem);
    if (data.products.some(badProduct) || data.sales.some(badSale)) throw Error('Isi backup tidak lolos pemeriksaan data.');
    const skus = new Set<string>();
    for (const p of data.products) {
      const k = String(p.sku).trim().toLowerCase();
      if (skus.has(k)) throw Error('Backup memiliki SKU duplikat.');
      skus.add(k);
    }
    const when = data.exportedAt ? new Date(data.exportedAt).toLocaleString('id-ID') : 'tanggal tidak diketahui';
    if (!confirm(`Pulihkan backup dari ${when}?\n\n${data.products.length.toLocaleString('id-ID')} produk\n${data.sales.length.toLocaleString('id-ID')} transaksi\n\nData perangkat saat ini akan diganti.`)) return;
    const old = snapshot();
    Object.assign(state, {
      products: data.products.map((p: any) => ({ ...p, price: Number(p.price), cost: Number(p.cost), stock: Number(p.stock) })),
      sales: data.sales,
      purchaseHistory: Array.isArray(data.purchaseHistory) ? data.purchaseHistory : [],
      cartDrafts: Array.isArray(data.cartDrafts) ? data.cartDrafts : old.cartDrafts,
      deletedDrafts: Array.isArray(data.deletedDrafts) ? data.deletedDrafts : old.deletedDrafts,
    });
    if (!persist()) { Object.assign(state, old); throw Error('Gagal menyimpan backup. Data lama dipertahankan.'); }
    try {
      localStorage.setItem('pos_cart_drafts', JSON.stringify(state.cartDrafts));
      localStorage.setItem('pos_deleted_drafts', JSON.stringify(state.deletedDrafts));
      if (data.customers) saveContacts({ ...contacts(), ...data.customers });
      if (data.settings) {
        localStorage.setItem('pos_store', String(data.settings.store || 'Toko Sejahtera'));
        localStorage.setItem('pos_cashier', String(data.settings.cashier || 'Admin'));
      }
    } catch { Object.assign(state, old); persist(); throw Error('Data utama pulih, tetapi pengaturan gagal disimpan.'); }
    state.cart = []; state.cartDraftId = null;
    show('settings'); toast('Backup berhasil dipulihkan');
  }, 'Backup tidak dapat dipulihkan');
}

export function resetAllData() {
  localStorage.removeItem(contactsKey()); // nomor WhatsApp pelanggan
  const old = snapshot();
  Object.assign(state, { products: [], sales: [], purchaseHistory: [], cartDrafts: [], deletedDrafts: [] });
  if (!persist()) { Object.assign(state, old); return; }
  try {
    for (const k of ['pos_cart_drafts', 'pos_deleted_drafts', 'pos_products', 'pos_sales', 'pos_store', 'pos_cashier']) localStorage.removeItem(k);
  } catch {
    Object.assign(state, old); persistDrafts(); persist();
    return toast('Reset tidak selesai. Data lama dipulihkan.');
  }
  state.cart = []; state.cartDraftId = null; invalidateSearch(); closeModal(); go('home'); toast('Seluruh data perangkat telah direset');
}
