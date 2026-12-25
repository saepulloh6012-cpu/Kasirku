"""PWA: install, buka tanpa server, transaksi offline, gabung tanpa ganda, pembersihan cache.
Env: DATABASE_URL (database kosong), SERVER_BIN."""
import base64, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8097'; failures = []; server = None
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok: failures.append(name)
def up():
    global server
    server = subprocess.Popen([os.environ['SERVER_BIN']], env={**os.environ, 'POS_USER': 'kasir', 'POS_PASSWORD': 'rahasia12', 'BIND_ADDR': '127.0.0.1:8097'}, stdout=subprocess.DEVNULL)
    time.sleep(1.5)
def down(): server.terminate(); server.wait()
H = {'Authorization': 'Basic ' + base64.b64encode(b'kasir:rahasia12').decode(), 'Content-Type': 'application/json'}
def api(method='GET', body=None):
    req = urllib.request.Request(URL + '/api/state', headers=H, method=method, data=json.dumps(body).encode() if body else None)
    with urllib.request.urlopen(req) as r: return json.load(r)
def stock(s): return next(p['stock'] for p in s['state']['pos_state']['products'] if p['id'] == 1)
def sell(g):
    g.evaluate("go('pos');openQtyEditor(1)"); g.click('.qty-save')
    g.locator('.cartbar button', has_text='Bayar').click(); g.click('#finishSaleButton'); g.click('.close'); g.wait_for_timeout(500)
up()
try:
    check('manifest dan ikon bisa diambil tanpa login', all(urllib.request.urlopen(URL + p).status == 200 for p in ('/manifest.webmanifest', '/icon-192.png', '/sw.js')))
    with sync_playwright() as p:
        b = p.chromium.launch(); c = b.new_context(http_credentials={'username': 'kasir', 'password': 'rahasia12'}); errors = []
        g = c.new_page(); g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept())
        g.goto(URL); g.evaluate('navigator.serviceWorker.ready.then(()=>1)'); g.wait_for_timeout(2500)
        g.evaluate("caches.open('kasirku-lama')")
        found = c.new_cdp_session(g).send('Page.getAppManifest')
        check('Chrome membaca manifest', found['url'].endswith('/manifest.webmanifest') and not found['errors'], found['url'])
        start = api(); n = len(start['state']['pos_state']['sales'])
        down(); g.reload(); g.wait_for_timeout(1000)
        check('terbuka tanpa server', g.evaluate('!!window.KASIR_CACHED && products.length > 0'))
        sell(g)
        check('status offline tampil', 'Offline' in g.inner_text('#netStatus'), g.inner_text('#netStatus'))
        g.reload(); g.wait_for_timeout(1000); sell(g); g.reload(); g.wait_for_timeout(1000)
        check('transaksi offline bertahan setelah dibuka ulang', g.evaluate('sales.length') == n + 2)
        # Perangkat lain menambah penjualan sebelum perangkat ini tersambung lagi.
        up(); now = api(); st = now['state']
        st['pos_state']['sales'].insert(0, {'id': 'TRX-LAIN', 'date': '2026-12-25T01:00:00Z', 'total': 4000, 'paid': 4000, 'method': 'Tunai', 'payments': [], 'items': [{'id': 1, 'name': 'Air', 'qty': 1, 'price': 4000, 'costSnapshot': 2500}]})
        next(x for x in st['pos_state']['products'] if x['id'] == 1)['stock'] -= 1
        api('PUT', {'baseVersion': now['version'], 'state': st})
        g.wait_for_timeout(35000)
        after = api(); ids = [s['id'] for s in after['state']['pos_state']['sales']]
        check('tergabung tanpa hilang dan tanpa ganda', len(ids) == n + 3 == len(set(ids)) and 'TRX-LAIN' in ids, ids)
        check('stok benar setelah gabung', stock(after) == stock(start) - 3, (stock(start), stock(after)))
        g.reload(); g.wait_for_timeout(2000)
        check('muat ulang tidak menggandakan', api()['version'] == after['version'] and g.evaluate('sales.length') == n + 3)
        sw = urllib.request.urlopen(URL + '/sw.js').read().decode()
        # Versi baru: service worker berganti, cache lama terhapus.
        g.route('**/nothing', lambda r: r.abort())
        g.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.unregister())"); g.reload(); g.wait_for_timeout(3000)
        keys = g.evaluate('caches.keys()')
        check('cache lama dibersihkan', len(keys) == 1 and keys[0] in sw, keys)
        check('tanpa error JavaScript', not errors, errors)
        b.close()
finally: down()
print(f'\n{len(failures)} gagal'); sys.exit(bool(failures))
