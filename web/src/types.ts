export type Id = string | number;

export interface Product {
  id: Id; name: string; sku: string; price: number; cost: number; stock: number;
  cat?: string; icon?: string; unit?: 'kg'; unlimited?: boolean; barcode?: string;
}
export interface CartLine {
  id: Id; name: string; sku?: string; price: number; qty: number;
  basePrice?: number; unit?: 'kg'; discount?: number; note?: string;
}
export interface SaleItem extends CartLine { cost?: number; costSnapshot?: number; costEstimated?: boolean }
export interface Payment { amount: number; date: string; method?: string }
export interface Sale {
  id: string; date: string; items: SaleItem[]; total: number; paid: number; method?: string;
  status?: string; customer?: string; cashTendered?: number; change?: number; payments?: Payment[];
}
export interface Purchase {
  id: string; date: string; productId: Id; productName: string; sku: string;
  qty: number; cost: number; supplier: string; reference: string;
}
export interface Draft {
  id: string; customer: string; note?: string; createdAt?: string; updatedAt?: string; date?: string;
  deletedAt?: string; restoredAt?: string; cashier?: string; items: CartLine[]; qty: number; total: number;
}
export type PageKey =
  | 'home' | 'pos' | 'products' | 'reports' | 'menu' | 'drafts'
  | 'history' | 'purchases' | 'receivables' | 'customers' | 'settings';
export type Period = '7 hari' | '30 hari' | 'Semua';
