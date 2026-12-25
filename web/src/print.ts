// Receipt printing for 58 mm and 80 mm thermal rolls. The page is sized to the receipt,
// so the printer feeds only as much paper as needed.
const KEY = 'pos_paper'; // per device: each till may have a different printer
const ROLLS = { '58': { page: 58, print: 48, font: 9 }, '80': { page: 80, print: 72, font: 11 } };

export const paperWidth = (): keyof typeof ROLLS => (localStorage.getItem(KEY) === '80' ? '80' : '58');
export const setPaperWidth = (value: string) => localStorage.setItem(KEY, value === '80' ? '80' : '58');

/** Receipt layout, used both to measure the height on screen and to print. */
function layout(scope: string, width: number, font: number) {
  return `${scope}{box-sizing:border-box;width:${width}mm;margin:0 auto;padding:2mm 0;border:0;border-radius:0;background:#fff;color:#000;
    font:${font}px/1.35 ui-monospace,"Courier New",monospace;overflow-wrap:anywhere}
  ${scope} *{color:#000}
  ${scope} h3{font-size:${font + 3}px;margin:0 0 1mm;text-align:center}
  ${scope} hr{border:0;border-top:1px dashed #000;margin:1.5mm 0}
  ${scope} .rline{display:flex;justify-content:space-between;gap:2mm;margin:1mm 0}
  ${scope} .rline>:first-child{min-width:0;flex:1}
  ${scope} .rline>:last-child{white-space:nowrap;text-align:right}`;
}

export function preparePrint() {
  document.getElementById('print-style')?.remove();
  const receipt = document.querySelector<HTMLElement>('#modalback.show .receipt');
  if (!receipt) return;
  const roll = ROLLS[paperWidth()];
  const style = document.head.appendChild(document.createElement('style'));
  style.id = 'print-style';

  style.textContent = layout('.receipt.measuring', roll.print, roll.font);
  receipt.classList.add('measuring');
  const mm = receipt.getBoundingClientRect().height * 25.4 / 96;
  receipt.classList.remove('measuring');
  // Extra feed for the tear bar. Never shorter than wide, which would print sideways.
  const height = Math.max(roll.page + 1, Math.ceil(mm) + 6);

  style.textContent = `@page{size:${roll.page}mm ${height}mm;margin:0}
  @media print{
    html,body{width:${roll.page}mm!important;min-width:0!important;min-height:0!important;height:auto!important;margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important}
    .app,.toast,.modalhead,#modalBody>:not(.receipt){display:none!important}
    #modalback.show{display:block!important;position:static!important;padding:0!important;background:none!important;backdrop-filter:none!important;animation:none!important}
    #modalback.show .modal{width:100%!important;max-width:none!important;max-height:none!important;overflow:visible!important;margin:0!important;padding:0!important;border-radius:0!important;box-shadow:none!important;scrollbar-gutter:auto!important;animation:none!important;transform:none!important}
    ${layout('#modalback .receipt', roll.print, roll.font)}
  }`;
}

export function printReceipt() {
  preparePrint();
  window.print();
}
