// Halaman aplikasi Android = build web yang sama + jembatan ke fitur HP. Jalankan setelah build web.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../web/dist/index.html');
const at = html.indexOf('<head>') + 6;
mkdirSync(new URL('www/', import.meta.url), { recursive: true });
writeFileSync(new URL('www/index.html', import.meta.url), html.slice(0, at) + `\n<script>${read('node_modules/@zxing/library/umd/index.min.js').replaceAll('</script', '<\\/script')}</script>\n<script>${read('scan.js')}</script>\n<script>${read('native.js')}</script>` + html.slice(at));
