// iPhone/iPad have no Web Bluetooth: the receipt is shared as a picture to a printer app.
import { escposData } from './escpos';
import { paperWidth, printReceipt } from './print';
import type { Sale } from './types';

export const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function receiptImage(s: Sale) {
  const width = paperWidth() === '80' ? 576 : 384, line = 26, font = '20px Menlo, "Courier New", monospace';
  const rows: { text: string; center: boolean }[] = [];
  let center = false;
  // The ESC/POS text is the layout; its alignment commands say which part is centred.
  escposData(s).replace('\x1b@', '').split(/(\x1ba[\x00\x01])/).forEach(part => {
    if (part.startsWith('\x1ba')) center = part.endsWith('\x01');
    else part.replace(/^\n|\n$/g, '').split('\n').forEach(text => { if (part) rows.push({ text, center }); });
  });
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = rows.length * line + 24;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, width, canvas.height);
  g.fillStyle = '#000'; g.font = font; g.textBaseline = 'top';
  rows.forEach((r, i) => {
    g.textAlign = r.center ? 'center' : 'left';
    g.fillText(r.text, r.center ? width / 2 : 0, 12 + i * line, width);
  });
  return canvas.toDataURL('image/png');
}

/** Must run straight from the tap: iOS only opens the share sheet on a user gesture. */
export function shareReceipt(s: Sale) {
  const bytes = Uint8Array.from(atob(receiptImage(s).split(',')[1]), c => c.charCodeAt(0));
  const files = [new File([bytes], 'struk.png', { type: 'image/png' })];
  if (!navigator.canShare?.({ files })) return printReceipt();
  navigator.share({ files }).catch(e => { if (e.name !== 'AbortError') printReceipt(); });
}
