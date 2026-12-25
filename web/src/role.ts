// `window.KASIR` is set by the server adapter; it is absent when the app runs without a server.
const server = () => (window as { KASIR?: { cashier: string | null } }).KASIR;
export const hasServer = () => !!server();
/** Username of the signed-in cashier; null for the owner. */
export const cashierLogin = () => server()?.cashier ?? null;
export const isCashier = () => !!cashierLogin();
/** Screens only the owner opens. The server enforces what a cashier may save. */
export const ownerOnly = ['reports', 'purchases', 'settings'];
