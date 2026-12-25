// Versi statis (GitHub Pages) yang bisa diinstal dan jalan offline, tanpa server/sinkronisasi.
// Pakai: npm run build && node pages.mjs <folder-keluaran>
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'pages';
const src = new URL('../backend/static/', import.meta.url);
const read = f => readFileSync(new URL(f, src), 'utf8');

const boot = `<link rel="manifest" href="manifest.webmanifest">
<script>
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
navigator.storage?.persist?.().catch(() => {});
addEventListener('DOMContentLoaded', () => {
  const b = document.createElement('div');
  b.id = 'netStatus'; b.setAttribute('role', 'status'); b.textContent = 'Offline · tersimpan di perangkat';
  b.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 4px);left:50%;transform:translateX(-50%);z-index:9999;pointer-events:none;padding:2px 10px;border-radius:99px;font:600 11px sans-serif;color:#fff;background:#a14b12;white-space:nowrap';
  const show = () => { b.hidden = navigator.onLine; };
  document.body.appendChild(b); show(); addEventListener('online', show); addEventListener('offline', show);
});
</script>
<script>
${read('install.js')}</script>
`;
const html = readFileSync(new URL('dist/index.html', import.meta.url), 'utf8');
const at = html.indexOf('</head>');
const page = html.slice(0, at) + boot + html.slice(at);

const manifest = JSON.parse(read('manifest.webmanifest'));
delete manifest.id;
manifest.start_url = manifest.scope = './';
manifest.icons.forEach(i => { i.src = i.src.slice(1); });

cpSync(new URL('icons/', src), out, { recursive: true });
writeFileSync(`${out}/index.html`, page);
writeFileSync(`${out}/manifest.webmanifest`, JSON.stringify(manifest, null, 2));
const sw = read('sw.js');
writeFileSync(`${out}/sw.js`, sw.replace('__VERSION__', createHash('sha256').update(page + sw).digest('hex').slice(0, 16)));
writeFileSync(`${out}/.nojekyll`, '');
