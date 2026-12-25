"""Cashier accounts, their server-side limits, product report and cash closing.
Env: POS_URL of a server started with POS_USER=kasir POS_PASSWORD=rahasia12 POS_SIGNUP=1 on an empty database."""
import base64, json, os, sys, urllib.error, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright

URL = os.environ.get('POS_URL', 'http://127.0.0.1:8099')
failures = []
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok: failures.append(name)
def auth(u, p): return {'Authorization': 'Basic ' + base64.b64encode(f'{u}:{p}'.encode()).decode()}
OWNER, ANI = auth('kasir', 'rahasia12'), auth('ani', 'password1')
def call(path, headers, method='GET', body=None):
    req = urllib.request.Request(URL + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={**headers, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r: raw = r.read(); return r.status, json.loads(raw) if raw and path != '/' else None
    except urllib.error.HTTPError as e: return e.code, None
def server(): return call('/api/state', OWNER)[1]

with sync_playwright() as p:
    b = p.chromium.launch(); errors = []
    def till(headers):
        g = b.new_context(extra_http_headers=headers).new_page(); g.on('pageerror', lambda e: errors.append(str(e)))
        g.on('dialog', lambda d: d.accept()); g.goto(URL); g.wait_for_timeout(1500); return g
    boss = till(OWNER)
    boss.evaluate("go('settings')"); boss.fill('#cashierUser', 'ani'); boss.fill('#cashierPass', 'password1'); boss.click('#addCashier')
    boss.wait_for_timeout(1500)
    check('pemilik membuat akun kasir', call('/api/cashiers', OWNER)[1]['cashiers'] == ['ani'])

    ani = till(ANI)
    nav = ani.locator('#nav button').all_inner_texts()
    ani.evaluate("go('settings')")
    check('kasir tidak melihat laporan dan pengaturan', 'Laporan' not in nav and ani.evaluate('page') == 'home', nav)
    def sell(g):
        g.evaluate("go('pos')"); g.locator('.pos-tap-product', has_text='Air Mineral').click(); g.click('.qty-save')
        g.locator('.cartbar button', has_text='Bayar').click(); g.click('#finishSaleButton'); g.click('.close'); g.wait_for_timeout(1500)
    before = server(); sell(ani); after = server()
    stock = lambda s: next(x['stock'] for x in s['state']['pos_state']['products'] if x['id'] == 1)
    check('penjualan kasir tersimpan atas namanya', after['version'] > before['version'] and after['state']['pos_state']['sales'][0].get('cashier') == 'ani'
          and stock(after) == stock(before) - 1, (before['version'], after['version']))

    def tamper(change):
        now = server(); state = now['state']; change(state)
        return call('/api/state', ANI, 'PUT', {'baseVersion': now['version'], 'state': state})[0]
    st = lambda s: s['pos_state']
    codes = [tamper(lambda s: st(s)['products'][0].update(price=1)), tamper(lambda s: st(s)['sales'].pop()),
             tamper(lambda s: st(s)['products'][0].update(stock=999)), tamper(lambda s: st(s)['sales'][-1].update(total=1)),
             tamper(lambda s: s.update(pos_store='Lain'))]
    check('server menolak perubahan yang bukan hak kasir', codes == [403] * 5, codes)
    check('kasir tidak bisa mengelola akun', call('/api/cashiers', ANI)[0] == 403
          and call('/api/cashiers', ANI, 'POST', {'username': 'x_y', 'password': 'password1'})[0] == 403)
    sell(ani)

    boss.reload(); boss.wait_for_timeout(1500); boss.evaluate("go('reports')")
    text = boss.locator('#productStats').inner_text()
    check('laporan per produk tampil', 'Air Mineral' in text and 'laba' in text, text)
    boss.evaluate("go('closing')"); boss.fill('#closingOpening', '50000')
    expected = int(''.join(c for c in boss.inner_text('#closingExpected') if c.isdigit()))
    boss.fill('#closingCounted', str(expected - 1000)); gap = boss.inner_text('#closingGap')
    boss.get_by_role('button', name='Simpan tutup kas').click(); boss.wait_for_timeout(300)
    check('tutup kas menghitung selisih dan menyimpan', expected > 50000 and '1.000' in gap
          and boss.evaluate("JSON.parse(localStorage.getItem('pos_closings')).length") == 1, (expected, gap))

    urllib.request.urlopen(URL + '/daftar', urllib.parse.urlencode({'username': 'toko-b', 'password': 'password1'}).encode())
    B = auth('toko-b', 'password1')
    check('paket basic tidak bisa menambah kasir', call('/api/cashiers', B, 'POST', {'username': 'budi', 'password': 'password1'})[0] == 402)
    check('toko lain tidak bisa menghapus kasir', call('/api/cashiers/ani', B, 'DELETE')[0] == 404)
    call('/api/cashiers/ani', OWNER, 'DELETE')
    check('kasir yang dihapus langsung tidak bisa masuk', call('/api/state', ANI)[0] == 401)
    check('tanpa error JavaScript', not errors, errors)
    b.close()
print(f'\n{len(failures)} gagal'); sys.exit(bool(failures))
