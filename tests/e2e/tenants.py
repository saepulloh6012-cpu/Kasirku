"""Two accounts sharing one browser must never see or overwrite each other's data.
Env: POS_URL of a server started with POS_SIGNUP=1 on an empty database."""
import base64, os, sys, urllib.parse, urllib.request
from playwright.sync_api import sync_playwright

URL = os.environ.get('POS_URL', 'http://127.0.0.1:8099')
def auth(u): return {'Authorization': 'Basic ' + base64.b64encode(f'{u}:password1'.encode()).decode()}
for u in ('toko-a', 'toko-b'):
    urllib.request.urlopen(URL + '/daftar', urllib.parse.urlencode({'username': u, 'password': 'password1'}).encode())

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(); g = ctx.new_page(); seen = []
    def visit(u):
        ctx.set_extra_http_headers(auth(u)); g.goto(URL); g.wait_for_timeout(1500)
        return g.evaluate("localStorage.getItem('pos_store')")
    visit('toko-a'); g.evaluate("localStorage.setItem('pos_store','Milik A')"); g.wait_for_timeout(1500)
    seen.append(visit('toko-b')); seen.append(visit('toko-a'))
    b.close()
ok = seen == [None, 'Milik A']
print('PASS' if ok else f'FAIL {seen}', 'isolasi akun di satu browser'); sys.exit(not ok)
