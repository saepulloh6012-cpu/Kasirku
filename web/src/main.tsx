import { createRoot } from 'react-dom/client';
import { App } from './App';
import { reportChartData } from './calc';
import { exportSales } from './data';
import { preparePrint } from './print';
import { openQtyEditor } from './modals/QtyEditor';
import { findProducts, state } from './store';
import { closeModal, go, onPaint, render, repaint, toast } from './ui';
import type { Sale } from './types';

// Global surface used by the server sync adapter (backend/static/sync.js) and the tests.
for (const key of ['products', 'sales', 'purchaseHistory', 'cartDrafts', 'deletedDrafts', 'cart', 'page', 'reportPeriod'] as const)
  Object.defineProperty(window, key, { get: () => state[key], set: value => { (state as Record<string, unknown>)[key] = value; } });
Object.assign(window, { render, go, toast, openQtyEditor, exportSales, reportChartData: (sales: Sale[]) => reportChartData(sales, state.reportPeriod) });

const root = createRoot(document.getElementById('root')!);
onPaint(() => root.render(<App />));
repaint();
// Indeks pencarian disiapkan saat HP senggang agar membuka Kasir tidak tersendat.
(window.requestIdleCallback || setTimeout)(() => findProducts(''));

window.addEventListener('beforeprint', preparePrint); // also covers the browser's own print menu

document.addEventListener('keydown', e => {
  const back = document.getElementById('modalback')!;
  if (!back.classList.contains('show')) return;
  if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
  if (e.key !== 'Tab') return;
  const nodes = [...back.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter(x => x.offsetParent !== null);
  if (!nodes.length) { e.preventDefault(); return; }
  const first = nodes[0], last = nodes[nodes.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
