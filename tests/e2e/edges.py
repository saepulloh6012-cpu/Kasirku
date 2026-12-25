"""Differential edge cases: validation, keyboard, long lists, on the legacy HTML and the React build."""
import pathlib, sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
BUILDS = {'lama': ROOT / 'pos-mobile-v15-3-qty-first.html', 'react': ROOT / 'web/dist/index.html'}

import json

OLD_DEMO = [dict(zip('id name sku price cost stock cat icon'.split(), r)) for r in [
    (1, 'Air Mineral 600ml', 'AM-600', 4000, 2500, 48, 'Minuman', '💧'), (2, 'Kopi Susu Botol', 'KSB-01', 12000, 7500, 16, 'Minuman', '☕'),
    (3, 'Roti Cokelat', 'RC-02', 8000, 4500, 22, 'Makanan', '🥐'), (4, 'Mi Instan Goreng', 'MIG-01', 3500, 2600, 60, 'Makanan', '🍜'),
    (5, 'Sabun Mandi', 'SM-90', 5500, 3800, 7, 'Rumah Tangga', '🧼'), (6, 'Tisu Wajah', 'TW-01', 9000, 6000, 12, 'Rumah Tangga', '🧻'),
    (7, 'Teh Melati', 'TM-01', 5000, 3000, 31, 'Minuman', '🍵'), (8, 'Keripik Kentang', 'KK-01', 11000, 7000, 0, 'Makanan', '🥔')]]
SEED = f"if (!localStorage.getItem('pos_state')) localStorage.setItem('pos_products', {json.dumps(json.dumps(OLD_DEMO))})"

def run(browser, path):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Jakarta', locale='id-ID')
    ctx.add_init_script(SEED)
    g = ctx.new_page(); seen, errors = [], []
    g.on('pageerror', lambda e: errors.append(str(e)))
    g.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    g.on('dialog', lambda d: d.accept())
    g.clock.install(time='2026-12-25T10:00:00+07:00')
    g.goto(path.as_uri())
    js = g.evaluate
    def wait(ms=400): g.clock.run_for(ms); g.wait_for_timeout(60)
    def note(label, value): seen.append((label, value))
    def toast(label): note(label, g.inner_text('#toast'))
    def shown(): return js("document.getElementById('modalback').classList.contains('show')")
    def go(p): js(f"go('{p}')"); wait()
    def press(text): g.locator('#view button, #modalBody button', has_text=text).last.dispatch_event('click')
    def click(sel): g.locator(sel).dispatch_event('click')

    # quantity editor validation
    go('pos'); g.locator('.pos-tap-product').first.click(); wait()
    g.fill('#qtyEditorValue', '999'); click('.qty-save'); toast('qty lebih dari stok')
    g.fill('#qtyEditorValue', '1'); g.check('#qtyDiscount'); g.fill('#qtyDiscountValue', '999999'); click('.qty-save'); toast('diskon terlalu besar')
    g.uncheck('#qtyDiscount'); click('.qty-addon-toggle'); click('.qty-save'); toast('add-on kosong')
    click('.qty-addon-toggle'); click('.qty-save'); wait()
    # payment validation
    press('Bayar'); wait(); g.fill('#paid', '0'); click('#finishSaleButton'); toast('bayar kurang')
    g.select_option('#paymentType', 'Tempo'); click('#finishSaleButton'); toast('piutang tanpa nama')
    g.fill('#customerName', 'A'); g.fill('#paid', '999999'); click('#finishSaleButton'); toast('uang muka berlebih')
    g.select_option('#paymentType', 'Lunas'); g.select_option('#paymethod', 'QRIS'); g.fill('#paid', '999999'); click('#finishSaleButton'); toast('non-tunai berlebih')
    g.select_option('#paymethod', 'Transfer bank'); note('bayar dipangkas', g.input_value('#paid'))
    g.keyboard.press('Escape'); note('escape menutup', shown())
    # cart: remove the only line
    press('Keranjang'); wait(); click('.remove-line'); wait(); note('keranjang kosong menutup', shown()); toast('hapus item')
    # product and stock-in validation
    go('products'); press('Tambah produk'); press('Simpan produk'); toast('produk kosong')
    g.fill('#pn', 'X'); g.fill('#psku', 'am-600'); g.fill('#pprice', '10'); press('Simpan produk'); toast('sku ganda')
    click('.close'); go('purchases'); press('Simpan stok masuk'); toast('stok masuk tanpa produk')
    go('settings'); press('Reset seluruh'); press('Hapus seluruh'); toast('reset tanpa konfirmasi'); click('#modalback'); note('klik latar menutup', shown())
    go('pos'); g.fill('#posSearch', 'zzz'); wait(); note('cari kosong', g.inner_text('#posProductList'))
    g.fill('#posSearch', ''); wait(); js("document.querySelector('.chip:nth-child(3)').click()"); wait(); note('kategori', g.inner_text('#posProductList'))
    # long list: a toast must not move the scroll position
    js("""()=>{for(let i=0;i<3000;i++)products.push({id:100+i,name:'Barang '+i,sku:'B'+i,price:1000,cost:500,stock:5,cat:'Lainnya'})}""")
    js("document.querySelector('.chip').click()"); go('home'); go('pos')
    js("(e=>e.scrollHeight>e.clientHeight+5?e.scrollTop=60000:window.scrollTo({top:60000,behavior:'instant'}))(document.getElementById('posProductList'))"); wait()
    click('button[aria-label="Notifikasi"]'); wait(2500)
    note('posisi gulir bertahan', js("document.getElementById('posProductList').scrollTop+window.scrollY>1000"))
    note('baris terlihat', 'Barang' in g.inner_text('#posProductList'))
    note('DOM tetap ringan', js("document.querySelectorAll('#posProductList .virtual-row').length") < 40)
    ctx.close()
    return seen, errors

with sync_playwright() as p:
    b = p.chromium.launch()
    results = {k: run(b, v) for k, v in BUILDS.items()}
    b.close()
failures = 0
for (label, old), (_, new) in zip(results['lama'][0], results['react'][0]):
    ok = old == new; failures += not ok
    print(('PASS ' if ok else 'FAIL ') + label + ('' if ok else f'  lama={old!r} react={new!r}'))
for name, (_, errors) in results.items():
    if errors: failures += 1; print('FAIL error', name, errors[:3])
print(f'\n{failures} gagal'); sys.exit(bool(failures))
