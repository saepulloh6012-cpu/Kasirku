"""Print the receipt to PDF and check it fits 58 mm and 80 mm thermal paper on a single page."""
import pathlib, re, subprocess, sys
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp')
failures = []

def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'))
    if not ok: failures.append(name)

with sync_playwright() as p:
    b = p.chromium.launch()
    for width, items in [(58, 1), (80, 1), (58, 40), (80, 40)]:
        g = b.new_page(viewport={'width': 390, 'height': 844}, locale='id-ID')
        g.goto((ROOT / 'web/dist/index.html').as_uri())
        g.evaluate('window.print=()=>{}')
        g.evaluate(f"""()=>{{for(let i=0;i<{items};i++){{products.push({{id:100+i,name:'Minyak Goreng Kemasan Sangat Panjang '+i,sku:'M'+i,price:1250000,cost:1,stock:9}});
          cart.push({{id:100+i,name:products.at(-1).name,price:1250000,qty:2}})}}go('pos')}}""")
        g.locator('.cartbar button', has_text='Bayar').click(); g.click('#finishSaleButton')
        g.select_option('#paperWidth', str(width))
        g.get_by_role('button', name='Cetak / Simpan PDF').click()
        pdf = OUT / f'struk-{width}-{items}.pdf'
        g.pdf(path=str(pdf), prefer_css_page_size=True, print_background=True)
        info = subprocess.check_output(['pdfinfo', str(pdf)], text=True)
        pages = int(re.search(r'Pages:\s+(\d+)', info)[1])
        w, h = map(float, re.search(r'Page size:\s+([\d.]+) x ([\d.]+)', info).groups())
        text = subprocess.check_output(['pdftotext', '-layout', str(pdf), '-'], text=True)
        label = f'{width} mm, {items} item'
        check(f'{label}: satu halaman', pages == 1, pages)
        check(f'{label}: lebar kertas', abs(w * 25.4 / 72 - width) < 1, w * 25.4 / 72)
        check(f'{label}: isi lengkap, tanpa tombol', 'Toko Sejahtera' in text and 'Terima kasih' in text and 'Cetak' not in text and 'Selesai' not in text)
        g.reload(); check(f'{label}: pilihan kertas tersimpan', g.evaluate("localStorage.getItem('pos_paper')") == str(width))
        g.context.close()
    b.close()
print(f'\n{len(failures)} gagal'); sys.exit(bool(failures))
