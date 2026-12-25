"""Differential regression: the same UI script runs against the original HTML
(file://) and against the Rust server; screens, data and exports must match.

Env: POS_URL, DATABASE_URL (the server's database, it is truncated), SERVER_BIN.
"""
import json, os, pathlib, re, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
ORIGINAL = (ROOT / 'pos-mobile-v15-3-qty-first.html').as_uri()
URL = os.environ.get('POS_URL', 'http://127.0.0.1:8099')
DB = os.environ['DATABASE_URL']
BIN = os.environ.get('SERVER_BIN', str(ROOT / 'backend/target/debug/kasirku-server'))
CRED = {'username': 'kasir', 'password': 'rahasia'}
NOW = '2026-12-25T10:00:00+07:00'
PAGES = 'home pos products reports menu drafts history purchases receivables customers settings'.split()
failures, server = [], None

def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok: failures.append(name)

def start():
    global server
    env = dict(os.environ, BIND_ADDR=URL.split('//')[1], POS_USER=CRED['username'],
               POS_PASSWORD=CRED['password'], RUST_LOG='warn')
    server = subprocess.Popen([BIN], env=env)
    for _ in range(100):
        try: urllib.request.urlopen(URL + '/healthz', timeout=1); return
        except Exception: time.sleep(0.1)
    sys.exit('server did not start')

def stop():
    server.terminate(); server.wait(10)

def sql(q):
    return subprocess.check_output(['psql', DB, '-qtAc', q], text=True).strip()

def reset_db():
    sql('TRUNCATE products,sales,purchases,cart_drafts,deleted_drafts; UPDATE app_meta SET version=0,'
        'state_extra=NULL,has_purchases=false,has_drafts=false,has_deleted=false,store=NULL,cashier=NULL')

OLD_DEMO = [dict(zip('id name sku price cost stock cat icon'.split(), r)) for r in [
    (1, 'Air Mineral 600ml', 'AM-600', 4000, 2500, 48, 'Minuman', '💧'), (2, 'Kopi Susu Botol', 'KSB-01', 12000, 7500, 16, 'Minuman', '☕'),
    (3, 'Roti Cokelat', 'RC-02', 8000, 4500, 22, 'Makanan', '🥐'), (4, 'Mi Instan Goreng', 'MIG-01', 3500, 2600, 60, 'Makanan', '🍜'),
    (5, 'Sabun Mandi', 'SM-90', 5500, 3800, 7, 'Rumah Tangga', '🧼'), (6, 'Tisu Wajah', 'TW-01', 9000, 6000, 12, 'Rumah Tangga', '🧻'),
    (7, 'Teh Melati', 'TM-01', 5000, 3000, 31, 'Minuman', '🍵'), (8, 'Keripik Kentang', 'KK-01', 11000, 7000, 0, 'Makanan', '🥔')]]
SEED = f"if (!localStorage.getItem('pos_state')) localStorage.setItem('pos_products', {json.dumps(json.dumps(OLD_DEMO))})"

class Till:
    """One browser device."""
    def __init__(self, browser, url):
        self.ctx = browser.new_context(http_credentials=CRED, viewport={'width': 390, 'height': 844},
                                       timezone_id='Asia/Jakarta', locale='id-ID', accept_downloads=True)
        self.ctx.add_init_script(SEED)
        self.g = self.ctx.new_page(); self.errors, self.dialogs, self.downloads = [], [], []
        self.g.on('pageerror', lambda e: self.errors.append(str(e)))
        self.g.on('dialog', lambda d: (self.dialogs.append(d.message), d.accept()))
        self.g.on('download', lambda d: self.downloads.append(d))
        self.g.clock.set_fixed_time(NOW)
        self.g.goto(url)
    def js(self, s): return self.g.evaluate(s)
    def wait(self, ms=400): self.g.wait_for_timeout(ms)
    def go(self, p): self.js(f"go('{p}')"); self.wait()
    def btn(self, scope, text): self.g.locator(scope).locator('button', has_text=text).first.dispatch_event('click')
    def fill(self, i, v): self.g.fill('#' + i, str(v))
    def state(self):
        return self.js("""()=>Object.fromEntries(['pos_state','pos_cart_drafts','pos_deleted_drafts','pos_store','pos_cashier']
          .map(k=>{let v=localStorage.getItem(k);try{v=JSON.parse(v)}catch(e){}return[k,v]}))""")
    def download(self, action):
        with self.g.expect_download() as d: action()
        return pathlib.Path(d.value.path()).read_text(encoding='utf-8-sig')

def norm(value):
    """Random UUIDs (transactions, imported products) differ between runs; all else must match."""
    text = value if isinstance(value, str) else json.dumps(value, sort_keys=True, ensure_ascii=False)
    seen = {}
    return re.sub(r'[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}',
                  lambda m: seen.setdefault(m[0].lower(), f'UUID#{len(seen)}'), text, flags=re.I)

def scenario(t):
    g, seen = t.g, []
    def see(label):
        t.wait()
        t.js("document.querySelectorAll('[data-new]').forEach(e=>e.style.display='none')")  # features the legacy UI lacks
        modal = t.js("document.getElementById('modalback').classList.contains('show')")
        view = without_stock_rows(g.inner_text('#view'))
        # Intentional difference: right after a sale the original leaves the screen behind stale
        # (old cart and stock). Compare the receipt and the data only.
        if label in ('struk tunai', 'struk piutang', 'draft lunas'):
            view = ''
        seen.append((label, norm(view + (g.inner_text('#modalBody') if modal else '')), norm(t.state())))
    def tap(name): g.locator('.pos-tap-product', has_text=name).first.click()
    see('beranda awal')
    # cart: quantity, temporary price, discount, note
    t.go('pos'); t.fill('posSearch', 'air'); t.wait(); tap('Air Mineral')
    t.fill('qtyEditorValue', 3); g.check('#qtyTempPrice'); t.fill('qtyTempPriceValue', 4500)
    g.check('#qtyDiscount'); t.fill('qtyDiscountValue', 250); g.check('#qtyNote'); t.fill('qtyNoteValue', 'dingin')
    see('editor qty'); g.click('.qty-save'); t.fill('posSearch', ''); t.wait()
    # add-on
    tap('Kopi Susu'); g.click('.qty-addon-toggle')
    for i, v in [('Name', 'Es Batu'), ('Sku', 'ES-1'), ('Qty', 2), ('Cost', 500), ('Price', 1000), ('Stock', 5)]:
        t.fill('qtyAddon' + i, v)
    g.click('.qty-save'); see('keranjang add-on')
    t.btn('.cartbar', 'Keranjang'); g.get_by_role('button', name='Tambah jumlah').first.click(); see('ubah qty')
    g.click('.close'); t.btn('.cartbar', 'Bayar'); t.fill('paid', 100000); see('kembalian')
    g.click('#finishSaleButton'); see('struk tunai'); t.btn('#modalBody', 'Selesai')
    # credit sale with down payment
    t.go('pos'); tap('Roti'); t.fill('qtyEditorValue', 4); g.click('.qty-save')
    t.btn('.cartbar', 'Bayar'); g.select_option('#paymentType', 'Tempo'); t.fill('customerName', 'Budi'); t.fill('paid', 10000)
    g.click('#finishSaleButton'); see('struk piutang'); t.btn('#modalBody', 'Selesai')
    # non-cash
    t.go('pos'); tap('Sabun'); g.click('.qty-save'); t.btn('.cartbar', 'Bayar'); g.select_option('#paymethod', 'QRIS')
    g.click('#finishSaleButton'); g.click('.close')
    t.go('receivables'); see('piutang'); t.btn('#receivableList', 'Bayar'); t.fill('collectAmount', 5000)
    t.btn('#modalBody', 'Simpan pembayaran'); see('cicilan')
    # drafts: save, delete, restore, resume, pay
    t.go('pos'); tap('Teh'); g.click('.qty-save'); t.btn('.cartbar', 'Keranjang'); t.btn('#modalBody', 'Simpan draft')
    t.fill('draftCustomer', 'Sari'); t.fill('draftNote', 'nanti'); t.btn('#modalBody', 'Simpan draft'); see('draft')
    t.btn('.draft-actions', 'Hapus'); see('draft dihapus'); t.btn('#view', 'Histori'); t.btn('#view', 'Pulihkan'); see('draft pulih')
    t.btn('#view', 'Draft aktif'); t.btn('#view', 'Lanjut revisi'); see('draft dibuka')
    t.btn('.cartbar', 'Bayar'); g.click('#finishSaleButton'); g.click('.close'); see('draft lunas')
    # products: add, edit, search
    t.go('products'); t.btn('#view', 'Tambah produk')
    for i, v in [('pn', 'Gula 1kg'), ('psku', 'GL-1'), ('pcost', 12000), ('pprice', 15000), ('pstock', 9)]: t.fill(i, v)
    t.btn('#modalBody', 'Simpan produk'); see('produk baru')
    t.fill('prodSearch', 'gula'); t.wait(); g.locator('#productList .add').first.click(); t.fill('pprice', 16000)
    t.btn('#modalBody', 'Simpan produk'); see('produk diubah')
    # CSV import
    g.set_input_files('#productImportFile', files=[{'name': 'p.csv', 'mimeType': 'text/csv', 'buffer':
        b'sku,nama,kategori,harga_modal,harga_jual,stok\nGL-1,Gula Pasir,Makanan,12500,16500,20\nGR-1,Garam,Lainnya,2000,3000,40\nX,,,,0,1\n'}])
    see('import csv')
    # stock in
    t.go('purchases'); t.fill('purchaseSearch', 'garam'); t.wait(); g.locator('#purchaseProductResults button').first.click()
    t.fill('purchaseSupplier', 'PT A'); t.fill('purchaseRef', 'F-1'); t.fill('purchaseQty', 12); t.fill('purchaseCost', 2100)
    t.btn('#view', 'Simpan stok masuk'); see('stok masuk')
    t.go('settings'); t.fill('storeName', 'Toko Uji'); t.fill('cashier', 'Rina'); t.btn('#view', 'Simpan pengaturan'); see('pengaturan')
    for p in PAGES: t.go(p); see('halaman ' + p)
    t.go('reports')
    for period in ['7 hari', '30 hari', 'Semua']: t.btn('.tabs', period); see('laporan ' + period)
    t.go('history'); t.fill('historySearch', 'budi'); see('cari riwayat')
    g.locator('#historyList .history-row').first.click(); see('detail')
    t.btn('#modalBody', 'struk'); see('struk ulang'); g.click('.close')
    # receipt print and camera barcode scan (camera and detector are stubbed)
    t.js('''()=>{window.printed=0;window.print=()=>window.printed++;
      window.BarcodeDetector=class{static async getSupportedFormats(){return['ean_13']} async detect(){return[{rawValue:'GR-1'}]}};
      Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{
        const c=document.createElement('canvas');c.getContext('2d').fillRect(0,0,9,9);return c.captureStream(5)}}})}''')
    t.go('history'); g.locator('#historyList .history-row').first.click(); t.btn('#modalBody', 'struk'); t.btn('#modalBody', 'Cetak')
    seen.append(('cetak', str(t.js('window.printed')), norm(t.state()))); g.click('.close')
    t.go('pos'); g.click('.scan'); t.wait(1500); see('pindai barcode')
    exports = {}
    t.go('reports'); exports['csv penjualan'] = t.download(lambda: t.btn('#view', 'Ekspor CSV'))
    t.go('settings')
    exports['csv produk'] = t.download(lambda: t.btn('#view', 'Ekspor master produk'))
    exports['template'] = t.download(lambda: t.btn('#view', 'Template produk'))
    backup = t.download(lambda: t.btn('#view', 'Backup semua data'))
    exports['backup'] = backup
    t.btn('#view', 'Reset seluruh'); t.fill('resetConfirm', 'RESET'); t.btn('#modalBody', 'Hapus seluruh data'); see('reset')
    t.go('settings')
    g.set_input_files('#backupImportFile', files=[{'name': 'b.json', 'mimeType': 'application/json', 'buffer': backup.encode()}])
    see('pulihkan backup'); t.go('home'); see('akhir')
    return seen, {k: norm(v) for k, v in exports.items()}

def without_change(screen):
    """Intentional difference: the original counts the Rp2.000 change of demo sale TRX-001 as income."""
    return re.sub(r'(Pendapatan (?:masuk|diterima)\s+Rp\s)([\d.]+)',
                  lambda m: m[0] if m[2] == '0' else m[1] + f"{int(m[2].replace('.', '')) - 2000:,}".replace(',', '.'), str(screen))

def without_stock_rows(screen):
    """The stock list now scrolls with the page, so different rows are on screen; stock values are compared as data."""
    return re.split('Stok saat ini', screen)[0]

def without_button(screen):
    return str(screen).replace('Tambah data contoh\n', '')  # new in this version

def server_data():
    req = urllib.request.Request(URL + '/api/state', headers={'Authorization': 'Basic a2FzaXI6cmFoYXNpYQ=='})
    return json.load(urllib.request.urlopen(req))

def comparable(state):
    s = json.loads(json.dumps(state))
    if s.get('pos_state'): s['pos_state'].pop('updatedAt', None)
    return s

def sell(t, name='Air Mineral'):
    t.go('pos'); t.g.locator('.pos-tap-product', has_text=name).first.click(); t.g.click('.qty-save')
    t.btn('.cartbar', 'Bayar'); t.g.click('#finishSaleButton'); t.g.click('.close'); t.wait(600)

def stock(state, pid=1):
    return next(p['stock'] for p in state['pos_state']['products'] if p['id'] == pid)

with sync_playwright() as p:
    b = p.chromium.launch(); start(); reset_db()
    try:
        old, new = Till(b, ORIGINAL), Till(b, URL)
        (a, ax), (z, zx) = scenario(old), scenario(new)
        check(f'{len(a)} titik banding: layar identik', [(l, without_change(s)) for l, s, _ in a] == [(l, without_button(s)) for l, s, _ in z],
              [x[0] for x, y in zip(a, z) if without_change(x[1]) != without_button(y[1])])
        check(f'{len(a)} titik banding: data identik', [d for *_, d in a] == [d for *_, d in z],
              [x[0] for x, y in zip(a, z) if x[2] != y[2]])
        for k in ax: check('ekspor identik: ' + k, ax[k] == zx[k])
        check('dialog identik', old.dialogs == new.dialogs, (old.dialogs, new.dialogs))
        check('cetak & pindai barcode berjalan', dict((l, s) for l, s, _ in z)['cetak'] == '1'
              and 'Garam' in dict((l, s) for l, s, _ in z)['pindai barcode'])
        check('tanpa error JavaScript', not old.errors and not new.errors, (old.errors, new.errors))
        new.wait(1000)
        check('database = browser', comparable(server_data()['state']) == comparable(new.state()))

        fresh = Till(b, URL)
        check('perangkat baru melihat data sama', comparable(fresh.state()) == comparable(new.state()))
        v = server_data()['version']; fresh.g.reload(); fresh.wait(1500)
        check('muat ulang tidak menulis ulang', server_data()['version'] == v, (v, server_data()['version']))
        stop(); start(); fresh.g.reload()
        check('data bertahan setelah server restart', comparable(fresh.state()) == comparable(new.state()))

        # remote change reaches an idle device
        before = stock(new.state()); sell(fresh); new.go('home'); new.wait(6500)
        check('perangkat lain tersegarkan otomatis', new.js("products.find(p=>p.id===1).stock") == before - 1)

        # offline sale is queued and delivered
        stop(); sell(fresh); offline_stock = stock(fresh.state()); start(); fresh.wait(9000)
        check('transaksi saat server mati terkirim', stock(server_data()['state']) == offline_stock)

        # offline sale survives closing/reloading the tab
        fresh.ctx.route('**/api/state', lambda r: r.abort()); sell(fresh); kept = stock(fresh.state())
        fresh.ctx.unroute('**/api/state'); fresh.g.reload(); fresh.wait(1500)
        check('antrean bertahan setelah muat ulang', stock(server_data()['state']) == kept and stock(fresh.state()) == kept)

        # two devices selling at once: both sales are kept, none doubled
        new.g.reload(); new.wait(); fresh.g.reload(); fresh.wait(); start_stock = stock(server_data()['state'])
        sell(new); sell(fresh); fresh.wait(1500)
        check('penjualan dua perangkat digabung', stock(server_data()['state']) == start_stock - 2)

        # other conflicts: stale device must not overwrite, and keeps a restorable copy
        new.g.reload(); new.wait(); fresh.g.reload(); fresh.wait(); start_stock = stock(server_data()['state'])
        sell(new)
        fresh.js("products[0].price+=1; localStorage.setItem('pos_state', JSON.stringify({products,sales,purchaseHistory}))"); fresh.wait(1500)
        check('konflik tidak menimpa server', stock(server_data()['state']) == start_stock - 1)
        copy = fresh.js("JSON.parse(localStorage.getItem('pos_sync_conflict')||'null')")
        check('konflik: salinan backup tersimpan & diunduh', bool(copy) and copy['format'] == 'POS-MOBILE-BACKUP'
              and len(fresh.downloads) >= 1 and any('perangkat lain' in d for d in fresh.dialogs))
        check('tanpa error JavaScript (server)', not new.errors and not fresh.errors, (new.errors, fresh.errors))

        # data already in a browser is uploaded to an empty database
        reset_db(); new.g.reload(); new.wait(1500)
        check('database kosong diisi dari data browser', comparable(server_data()['state']) == comparable(new.state()))
    finally:
        stop(); b.close()
print(f'\n{len(failures)} gagal'); sys.exit(bool(failures))
