"""Jembatan Android dengan Capacitor tiruan. Jalankan dulu: cd web && npm run build && node ../mobile/prepare.mjs"""
import base64, json, pathlib, sys, tempfile
from playwright.sync_api import sync_playwright
URL = (pathlib.Path(__file__).parents[2] / 'mobile/www/index.html').resolve().as_uri()
FAKE = """window.calls=[];window.Capacitor={isNativePlatform:()=>true,Plugins:{App:{addListener:(n,f)=>window.back=f}},
nativePromise:async(p,m,o)=>{calls.push([p,m,o]);return m==='writeFile'?{uri:'file:///x'}:m==='list'?{devices:[{name:'RPP02N',address:'AA'}]}:{}}}"""
CAMERA = """navigator.mediaDevices.getUserMedia=async()=>{const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');
const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'],P=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const R=d=>[...L[d]].map(b=>1-b).join(''),G=d=>[...R(d)].reverse().join(''),n='8992696404441';
const bits='101'+[...n.slice(1,7)].map((d,i)=>P[n[0]][i]==='L'?L[d]:G(d)).join('')+'01010'+[...n.slice(7)].map(R).join('')+'101';
const draw=()=>{x.fillStyle='#fff';x.fillRect(0,0,640,480);x.fillStyle='#000';[...bits].forEach((b,i)=>{if(b==='1')x.fillRect(130+i*4,140,4,200)})};draw();setInterval(draw,50);return c.captureStream(20)}"""
failures = []
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok: failures.append(name)
with sync_playwright() as p:
    b = p.chromium.launch(); errors = []
    def phone():
        g = b.new_context(user_agent='Mozilla/5.0 (Linux; Android 14; wv) Chrome/140 Mobile').new_page()
        g.add_init_script(FAKE); g.on('pageerror', lambda e: errors.append(str(e))); g.on('dialog', lambda d: d.accept()); g.goto(URL); return g
    old = phone()
    old.evaluate("go('pos');openQtyEditor(1)"); old.click('.qty-save'); old.locator('.cartbar button', has_text='Bayar').click(); old.click('#finishSaleButton')
    check('tombol yang tidak jalan di APK disembunyikan', not old.is_visible('text=Cetak / Simpan PDF') and not old.is_visible('#rawbtPrint'))
    old.click('#directPrint'); old.wait_for_timeout(800)
    check('cetak memakai plugin printer', any(c[0] == 'Printer' and c[1] == 'print' and c[2]['address'] == 'AA' for c in old.evaluate('calls')))
    old.evaluate('back()'); check('tombol kembali menutup dialog', not old.is_visible('#modalback.show'))
    old.evaluate("go('settings')"); old.click('text=Backup ke Google Drive'); old.wait_for_timeout(1000)
    calls = old.evaluate('calls'); written = next(c[2] for c in calls if c[1] == 'writeFile')
    data = json.loads(base64.b64decode(written['data']))
    check('backup dibagikan ke Drive', any(c[0] == 'Share' for c in calls) and written['path'].endswith('.json'))
    f = pathlib.Path(tempfile.mkdtemp()) / 'b.json'; f.write_text(json.dumps(data))
    new = phone(); new.evaluate("go('settings')"); new.set_input_files('#backupImportFile', str(f)); new.wait_for_timeout(1500); new.reload(); new.wait_for_timeout(800)
    check('HP baru: data pulih setelah restore', [s['id'] for s in data['sales']] == new.evaluate('sales.map(s=>s.id)'))
    new.evaluate("go('pos')"); new.evaluate('back()'); check('tombol kembali ke Beranda', new.evaluate('page') == 'home')
    # Scan kamera: kamera diganti gambar barcode EAN-13 bergerak, BarcodeDetector bawaan dihapus.
    cam = b.new_context().new_page(); cam.on('pageerror', lambda e: errors.append(str(e)))
    cam.add_init_script(FAKE + ";delete window.BarcodeDetector;" + CAMERA); cam.goto(URL)
    cam.evaluate("go('pos')"); cam.locator('.scan').first.click(); cam.wait_for_timeout(3000)
    got = cam.input_value('.search input'); check('scan kamera membaca barcode', got == '8992696404441', got)
    check('tanpa error JavaScript', not errors, errors); b.close()
print(f'\n{len(failures)} gagal'); sys.exit(bool(failures))
