// Bundles the app into one self-contained HTML file, which the Rust server embeds.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const js = (await build({
  entryPoints: ['src/main.tsx'], bundle: true, minify: true, write: false, format: 'iife',
  target: 'es2020', jsx: 'automatic', charset: 'utf8', legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
})).outputFiles[0].text;
const css = execFileSync('node_modules/.bin/tailwindcss', ['-i', 'src/styles/app.css', '--minify'], { encoding: 'utf8' });
const html = readFileSync('src/index.html', 'utf8')
  .replace('/*CSS*/', () => css)
  .replace('/*JS*/', () => js.replace(/<\/script/gi, '<\\/script'));
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
console.log(`dist/index.html ${(html.length / 1024).toFixed(0)} kB`);
