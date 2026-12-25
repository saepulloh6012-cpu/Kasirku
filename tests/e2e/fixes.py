"""Regression checks for frontend bugs. Runs the HTML directly; no server needed."""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

URL = (pathlib.Path(__file__).resolve().parents[2] / 'web/dist/index.html').as_uri()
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
    # Data lama: paid berisi uang diterima (melebihi total), ID teks vs angka, pencarian barcode.
    old = {'products': [dict(product(7, 'Susu', 5, cost=3000), barcode='899123')],
           'sales': [{'id': 'L1', 'date': '2026-12-25T09:00:00+07:00', 'total': 8000, 'paid': 10000, 'method': 'Tunai',
                      'items': [{'id': '7', 'name': 'Susu', 'qty': 2, 'price': 4000}]}], 'purchaseHistory': []}
    ctx2 = b.new_context(timezone_id='Asia/Jakarta', locale='id-ID')
    ctx2.add_init_script(f"localStorage.setItem('pos_state', {json.dumps(json.dumps(old))})")
    h = ctx2.new_page(); h.on('pageerror', lambda e: errors.append(str(e)))
    h.clock.install(time='2026-12-25T10:00:00+07:00'); h.goto(URL)
    for view, label in (('home', 'Pendapatan masuk'), ('reports', 'Pendapatan diterima')):
        h.evaluate(f"go('{view}')")
        got = h.locator('#view .card', has_text=label).locator('.amount').inner_text().replace('\xa0', ' ')
        check(f'{label} tidak melebihi total transaksi', got == 'Rp 8.000', got)
    cost = h.evaluate('sales[0].items[0].costSnapshot')
    check('migrasi HPP cocok untuk ID teks dan angka', cost == 3000, cost)
    h.evaluate("go('products')"); h.fill('#prodSearch', '899123'); h.clock.run_for(500)
    count = h.locator('#productListCount').inner_text()
    check('halaman Produk bisa mencari barcode', count == '1', count)

    # Satuan kg: 1/4, 1/2, 1, lalu 2; stok dan total tetap presisi.
    h.evaluate("products=[{id:9,name:'Gula',sku:'G',price:15001,cost:12000,stock:5,unit:'kg'}];cart=[];go('pos');openQtyEditor(9)")
    h.get_by_role('button', name='¼ kg').click(); h.click('.qty-save')
    check('1/4 kg masuk keranjang', h.evaluate('cart[0].qty') == 0.25)
    h.evaluate('openQtyEditor(9)')
    for _ in range(3): h.click('[aria-label="Tambah jumlah"]')
    check('tombol tambah: 1/4, 1/2, 1, 2', h.input_value('#qtyEditorValue') == '2')
    h.fill('#qtyEditorValue', '1,25'); h.click('.qty-save'); h.click('.cartbar .primary'); h.click('#finishSaleButton')
    got = h.evaluate('[sales[0].total, products[0].stock]')
    check('total dibulatkan rupiah dan stok berkurang tepat', got == [18751, 3.75], got)
    # Stok tak terbatas: bisa dijual, stok tidak berubah, tidak dihitung habis.
    h.click('.close')
    h.evaluate("products=[{id:10,name:'Jasa',sku:'J',price:5000,cost:0,stock:0,unlimited:true}];cart=[];go('pos');openQtyEditor(10)")
    h.fill('#qtyEditorValue', '500'); h.click('.qty-save'); h.click('.cartbar .primary'); h.click('#finishSaleButton')
    got = h.evaluate('[sales[0].total, products[0].stock]')
    check('stok tak terbatas: terjual tanpa mengurangi stok', got == [2500000, 0], got)
    h.click('.close'); h.evaluate("go('home')")
    empty = h.locator('#view .mini', has_text='Stok habis').locator('b').inner_text()
    check('stok tak terbatas tidak dihitung habis', empty == '0 produk', empty)
    # Android: tombol Print mengirim struk ESC/POS ke RawBT.
    ctx3 = b.new_context(user_agent='Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile', locale='id-ID')
    a = ctx3.new_page(); a.on('pageerror', lambda e: errors.append(str(e))); a.goto(URL)
    a.evaluate("go('pos');openQtyEditor(1)"); a.click('.qty-save'); a.click('.cartbar .primary'); a.click('#finishSaleButton')
    a.click('#rawbtPrint'); href = a.get_attribute('#rawbtPrint', 'href')
    import base64
    text = base64.b64decode(href[len('intent:base64,'):href.index('#Intent')]).decode('latin1')
    check('Print Android: isi struk dan lebar 32 kolom', 'scheme=rawbt' in href and 'Air Mineral 600ml x 1' in text and 'Total' in text
          and all(len(l.lstrip('\x1b@a\x00\x01')) <= 32 for l in text.split('\n')), text)
    # Tombol Print mengirim data ke printer Bluetooth (port serial tiruan).
    a.evaluate("""() => { window.sent = [];
      const port = { writable: null, async open() { this.writable = new WritableStream({ write: c => { sent.push(...c) } }) }, async close() {} };
      Object.defineProperty(navigator, 'serial', { value: { getPorts: async () => [], requestPort: async () => port } }) }""")
    a.click('#directPrint'); a.wait_for_timeout(500); a.click('#directPrint'); a.wait_for_timeout(500)
    printed = bytes(a.evaluate('sent')).decode('latin1')
    check('Print Bluetooth: dua kali cetak tanpa pilih ulang', printed.count('Terima kasih') == 2, printed[:80])
    # CSV master produk menyimpan satuan kg dan stok tak terbatas; tampilan kg tidak disebut "unit".
    catalogue = [dict(product(21, 'Gula', 2.5), unit='kg'), dict(product(22, 'Jasa', 0), unlimited=True)]
    h.evaluate(f"products={json.dumps(catalogue)};cart=[];purchaseHistory=[];go('products')")
    with h.expect_download() as d: h.get_by_role('button', name='Ekspor').click()
    exported = pathlib.Path(d.value.path()).read_bytes()
    h.evaluate("products=[]"); h.once('dialog', lambda x: x.accept())
    h.set_input_files('#productImportFile', files=[{'name': 'p.csv', 'mimeType': 'text/csv', 'buffer': exported}])
    h.wait_for_function('products.length > 0', timeout=3000)
    got = h.evaluate("products.map(p=>[p.name,p.stock,p.unit||'',!!p.unlimited])")
    check('ekspor lalu impor mempertahankan kg dan stok tak terbatas', got == [['Gula', 2.5, 'kg', False], ['Jasa', 0, '', True]], got)
    h.evaluate("go('purchases')")
    stock = h.locator('#purchaseStockList').text_content()
    check('stok kg ditampilkan dalam kg', '2,5 kg' in stock and 'unit' not in stock, stock)
    h.evaluate("sales=[{id:'K1',date:'2026-12-25T09:00:00+07:00',total:1,paid:1,items:[{id:21,name:'Gula',qty:0.25,price:4,unit:'kg'},{id:2,name:'Air',qty:2,price:1}]}];go('reports')")
    sold = h.locator('#view .mini', has_text='Produk terjual').locator('b').inner_text()
    check('barang timbang dihitung satu item di laporan', sold == '3 unit', sold)

    # Level harga dan satuan grosir.
    h.evaluate("products=[{id:31,name:'Gula',sku:'GK',price:16000,cost:14000,stock:20,unit:'kg'},{id:32,name:'Mi',sku:'MI',price:3000,cost:2500,stock:100}];cart=[];sales=[]")
    for pid, rows in ((31, [('seperempat', '0,25', '4500'), ('setengah', '0,5', '8500')]), (32, [('dus', '40', '105000')])):
        h.evaluate("go('products')"); h.clock.run_for(500)
        h.get_by_role('button', name='Edit ' + ('Gula' if pid == 31 else 'Mi')).click()
        for n, row in enumerate(rows):
            h.click('#addLevel')
            for label, v in zip(('Nama level', 'Isi level', 'Harga level'), row): h.get_by_label(label).nth(n).fill(v)
        h.get_by_role('button', name='Simpan produk').click()
    def buy(pid, qty):
        h.evaluate(f"cart=[];go('pos');openQtyEditor({pid})"); h.fill('#qtyEditorValue', qty); h.click('.qty-save')
        return h.evaluate('cart[0].amount')
    got = [buy(31, '0,25'), buy(31, '0,5'), buy(31, '1,75'), buy(32, '39'), buy(32, '43')]
    check('level harga kiloan dan dus', got == [4500, 8500, 16000 + 8500 + 4500, 117000, 114000], got)
    h.locator('.cartbar button', has_text='Bayar').click(); h.click('#finishSaleButton')
    got = h.evaluate('[sales[0].total, products.find(p=>p.id===32).stock]')
    check('total transaksi memakai level harga dan stok dalam satuan dasar', got == [114000, 57], got)
    h.locator('.close').click(); h.evaluate("go('purchases')"); h.fill('#purchaseSearch', 'MI'); h.clock.run_for(500)
    h.locator('#purchaseProductResults button').first.click(); h.select_option('#purchaseUnit', '40')
    h.fill('#purchaseQty', '2'); h.fill('#purchaseCost', '96000'); h.get_by_role('button', name='Simpan stok masuk').click()
    got = h.evaluate('(p=>[p.stock,p.cost])(products.find(p=>p.id===32))')
    check('stok masuk per dus dikonversi ke pcs', got == [137, 2400], got)
    h.evaluate("go('products')")
    with h.expect_download() as d: h.get_by_role('button', name='Ekspor').click()
    data = pathlib.Path(d.value.path()).read_bytes()
    h.evaluate("products=[]"); h.once('dialog', lambda x: x.accept())
    h.set_input_files('#productImportFile', files=[{'name': 'p.csv', 'mimeType': 'text/csv', 'buffer': data}])
    h.wait_for_function('products.length > 0', timeout=3000)
    got = h.evaluate('products.map(p=>(p.levels||[]).length)')
    check('level harga bertahan lewat CSV', got == [2, 1], got)

    # CSV tanpa kolom/isi stok dan modal tidak boleh menghapus data lama.
    def load_csv(text):
        h.evaluate("go('products')"); h.once('dialog', lambda x: x.accept())
        h.set_input_files('#productImportFile', files=[{'name': 'p.csv', 'mimeType': 'text/csv', 'buffer': text.encode()}])
        h.wait_for_timeout(100); h.clock.run_for(500)
    h.evaluate("products=[{id:41,name:'Teh',sku:'T',price:5000,cost:3000,stock:12,cat:'Minuman'}];purchaseHistory=[];cart=[]")
    for text in ('sku,nama,harga_jual\nT,Teh,6000', 'sku,nama,harga_jual,harga_modal,stok,kategori\nT,Teh,6000,,,'):
        load_csv(text); h.wait_for_function('products[0].price === 6000', timeout=3000)
        got = h.evaluate('(p=>[p.price,p.cost,p.stock,p.cat])(products[0])')
        check('impor CSV sebagian mempertahankan modal, stok, kategori', got == [6000, 3000, 12, 'Minuman'], got)
    h.evaluate("products=[{id:42,name:'-Gula',sku:'-G',price:5000,cost:3000,stock:1}]"); h.evaluate("go('home')"); h.evaluate("go('products')")
    with h.expect_download() as d: h.get_by_role('button', name='Ekspor').click()
    load_csv(pathlib.Path(d.value.path()).read_text(encoding='utf-8-sig'))
    got = h.evaluate('products.map(p=>[p.sku,p.name])')
    check('ekspor lalu impor nama berawalan minus tidak menggandakan', got == [['-G', '-Gula']], got)

    # Backup berisi nama panjang (diizinkan formulir) harus bisa dipulihkan.
    backup = {'format': 'POS-MOBILE-BACKUP', 'version': 5, 'sales': [], 'products': [product(50, 'N' * 200, 1)]}
    h.evaluate("go('settings')"); h.once('dialog', lambda x: x.accept())
    h.locator('input[type=file][accept*="json"]').set_input_files(files=[{'name': 'b.json', 'mimeType': 'application/json', 'buffer': json.dumps(backup).encode()}])
    h.wait_for_timeout(300)
    got = h.evaluate('products.map(p=>p.name.length)')
    check('backup dengan nama produk panjang bisa dipulihkan', got == [200], got)

    # Harga modal kosong di stok masuk tidak boleh menjadi Rp0.
    h.evaluate("products=[{id:60,name:'Kecap',sku:'KC',price:9000,cost:7000,stock:4}];purchaseHistory=[];go('purchases')")
    h.fill('#purchaseSearch', 'Kecap'); h.clock.run_for(500)
    h.locator('#purchaseProductResults button').first.click(); h.fill('#purchaseCost', ''); h.get_by_role('button', name='Simpan stok masuk').click()
    got = h.evaluate('[products[0].cost, products[0].stock]')
    check('stok masuk tanpa harga modal ditolak', got == [7000, 4], got)

    # Struk lama memakai nama kasir yang menjual, bukan yang sedang masuk.
    h.evaluate("sales=[{id:'R1',date:'2026-12-25T08:00:00+07:00',cashier:'ani',total:1000,paid:0,method:'Belum dibayar',payments:[],items:[{id:60,name:'Kecap',qty:1,price:1000}]}]")
    h.evaluate("localStorage.setItem('pos_cashier','Budi');go('history')")
    h.locator('#view', has_text='R1').get_by_text('R1').first.click(); h.get_by_role('button', name='Lihat / cetak struk').click()
    text = h.locator('.receipt').inner_text()
    check('struk menampilkan kasir yang menjual', 'ani' in text and 'Budi' not in text, text)

    # Sinkronisasi bisa mengganti daftar transaksi saat form piutang masih terbuka.
    h.click('.close'); h.evaluate("go('receivables')")
    h.locator('#view button', has_text='Bayar').first.click()
    h.evaluate("sales=JSON.parse(JSON.stringify(sales))")
    h.fill('#collectAmount', '400'); h.get_by_role('button', name='Simpan pembayaran').click()
    got = h.evaluate("[sales[0].payments.length, JSON.parse(localStorage.getItem('pos_state')).sales[0].payments.length]")
    check('pembayaran piutang tidak hilang setelah data disegarkan', got == [1, 1], got)

    # Keranjang langsung kosong setelah bayar, dan header tetap terlihat saat digulir.
    for width in (390, 900):
        k = b.new_page(viewport={'width': width, 'height': 600}); k.on('pageerror', lambda e: errors.append(str(e))); k.goto(URL)
        k.evaluate("go('pos');openQtyEditor(1)"); k.click('.qty-save'); k.locator('.cartbar button', has_text='Bayar').click(); k.click('#finishSaleButton')
        check(f'keranjang di layar kosong setelah bayar ({width})', k.locator('.cartbar').count() == 0)
        k.click('.close'); k.evaluate("go('pos');window.scrollTo({top:500,behavior:'instant'})"); k.wait_for_timeout(300)
        top = k.evaluate("[scrollY, document.querySelector('header.top').getBoundingClientRect().top]")
        check(f'header tetap muncul saat digulir ({width})', top[0] > 200 and -1 <= top[1] <= 30, top)

    # Master data toko: nama kolom sendiri, angka Indonesia, pemisah titik koma.
    master = ('Kode Item;Nama Item;Jenis;Merek;Rak;Tipe Item;Satuan;Harga Pokok;Harga Jual;Keterangan\n'
              '089686010015;INDOMIE AYAM BAWANG;FOOD;;;INV;PCs;2.640,00;2.950,00;\n'
              '011298711004;PULPEN WARNA;F/N;BNC;ALL;INV;PACKs;12.000,00;14.000,00;NON RETUR\n'
              '089686400045;SAMBAL;F/N;BNC;ALL;INV;BOTOL;6.300,00;6.623,44;\n'
              '1254543335696;TANPA HARGA;F/N;BNC;ALL;INV;PACKs;0,00;0,00;\n')
    h.evaluate("products=[];purchaseHistory=[];cart=[]"); load_csv(master)
    got = h.evaluate('products.map(p=>[p.sku,p.cost,p.price,p.unit||"",p.cat,p.brand||"",p.rack||""])')
    check('impor master data toko', got == [['089686010015', 2640, 2950, '', 'FOOD', '', ''],
          ['011298711004', 12000, 14000, 'pack', 'F/N', 'BNC', 'ALL'], ['089686400045', 6300, 6623.44, 'botol', 'F/N', 'BNC', 'ALL']], got)

    check('tanpa error JavaScript', not errors, errors)
    b.close()
print(f'\n{len(failures)} gagal'); sys.exit(bool(failures))
