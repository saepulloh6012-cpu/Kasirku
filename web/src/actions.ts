import { state, writeState } from './store';
import { toast } from './ui';

/** Save products, sales and purchases; reports failure so callers can roll back. */
export function persist(write: () => void = writeState) {
  try { write(); return true; } catch {
    toast('Penyimpanan perangkat penuh/gagal. Transaksi dibatalkan; ekspor backup atau gunakan backend.');
    return false;
  }
}

export function resetCartIfEmpty() { if (!state.cart.length) state.cartDraftId = null; }
