"""Regression checks for frontend bugs. Runs the HTML directly; no server needed."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

URL = (pathlib.Path(__file__).resolve().parents[2] / 'pos-mobile-v15-3-qty-first.html').as_uri()
failures = []

def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok: failures.append(name)

def product(pid, name, stock, price=4000, cost=2500):
    return {'id': pid, 'name': name, 'sku': f'S-{pid}', 'price': price, 'cost': cost, 'stock': stock, 'cat': 'Minuman'}

def sale(sid, date, total, cost):
    return {'id': sid, 'date': date, 'total': total, 'paid': total, 'method': 'Tunai', 'payments': [],
            'items': [{'id': 1, 'name': 'Air', 'qty': 1, 'price': total, 'costSnapshot': cost}]}

# Today is 25 Dec; 21 Dec is the first day of the newest 5-day chart bucket.
STATE = {'products': [product(1, 'Air', 5), product(2, 'Kosong', 0), product(3, 'Banyak', 50)],
         'sales': [sale('T1', '2026-12-21T12:00:00+07:00', 1000, 1500)], 'purchaseHistory': []}

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(timezone_id='Asia/Jakarta', locale='id-ID', accept_downloads=True)
    ctx.add_init_script(f"localStorage.setItem('pos_state', {json.dumps(json.dumps(STATE))})")
    g = ctx.new_page(); errors = []
    g.on('pageerror', lambda e: errors.append(str(e)))
    g.clock.install(time='2026-12-25T10:00:00+07:00')
    g.goto(URL)

    low = g.locator('#view .mini', has_text='Stok menipis').locator('b').all_inner_texts()
    check('jumlah stok menipis konsisten di beranda', low == ['1 produk', '1'], low)

    values = g.evaluate("reportPeriod='30 hari';reportChartData(sales).map(x=>x.value)")
    check('grafik 30 hari menghitung hari pertama tiap kelompok', values == [0, 0, 0, 0, 0, 1000], values)

    g.evaluate("go('reports')")
    with g.expect_download() as d: g.evaluate('exportSales()')
    row = pathlib.Path(d.value.path()).read_text(encoding='utf-8-sig').splitlines()[1]
    check('kerugian diekspor sebagai angka', '"-500"' in row, row)

    g.evaluate("go('pos');openQtyEditor(1)")
    g.check('#qtyTempPrice'); g.fill('#qtyTempPriceValue', '0'); g.click('.qty-save')
    g.evaluate('openQtyEditor(1)'); g.click('.qty-save')
    price = g.evaluate('cart[0].price')
    check('harga sementara Rp0 tidak hilang saat diedit', price == 0, price)

    g.evaluate("toast('a')"); g.clock.run_for(1500); g.evaluate("toast('b')"); g.clock.run_for(1000)
    check('notifikasi baru tidak ditutup timer lama', g.evaluate("document.getElementById('toast').classList.contains('show')"))
    check('tanpa error JavaScript', not errors, errors)
    b.close()
print(f'\n{len(failures)} gagal'); sys.exit(bool(failures))
