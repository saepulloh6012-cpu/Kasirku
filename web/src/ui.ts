// Screen, modal and toast control. Every change repaints synchronously.
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { state } from './store';
import { isCashier, ownerOnly } from './role';
import { stopBarcodeScanner } from './scanner';
import type { PageKey } from './types';

export const ui = {
  view: 'home' as PageKey,
  revision: 0,
  draftsHistory: false,
  modal: { key: 0, title: 'Form', body: null as ReactNode, open: false, qtyMode: false },
  toast: { message: '', visible: false },
};

let paint = () => {};
export const onPaint = (fn: () => void) => { paint = fn; };
export const repaint = () => flushSync(paint);

/** Draw a screen afresh without moving the navigation highlight. */
export function show(view: PageKey) { ui.view = view; ui.revision++; repaint(); }
export function render() { ui.draftsHistory = false; show(state.page); }
export function go(page: PageKey) { state.page = isCashier() && ownerOnly.includes(page) ? 'home' : page; render(); window.scrollTo({ top: 0, behavior: 'instant' }); }
export function showDrafts(history = false) { ui.draftsHistory = history; show('drafts'); }

let toastTimer = 0;
export function toast(message: string) {
  ui.toast = { message, visible: true };
  repaint();
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { ui.toast = { message, visible: false }; repaint(); }, 2100);
}

let lastFocused: HTMLElement | null = null, previousOverflow = '';
export function openModal(title: string, body: ReactNode, qtyMode = false) {
  if (!ui.modal.open) {
    lastFocused = document.activeElement as HTMLElement;
    previousOverflow = document.body.style.overflow;
  }
  ui.modal = { key: ui.modal.key + 1, title, body, open: true, qtyMode };
  repaint();
  document.body.classList.add('modal-open');
  document.body.style.overflow = 'hidden';
  const back = document.getElementById('modalback')!;
  const first = back.querySelector<HTMLElement>('#modalBody input:not([disabled]),#modalBody select:not([disabled]),#modalBody button:not([disabled]),.close');
  requestAnimationFrame(() => (first || back.querySelector<HTMLElement>('.modal'))?.focus());
}

export function closeModal() {
  stopBarcodeScanner();
  ui.modal = { ...ui.modal, open: false };
  repaint();
  document.body.classList.remove('modal-open');
  document.body.style.overflow = previousOverflow;
  if (lastFocused?.isConnected) lastFocused.focus();
}
