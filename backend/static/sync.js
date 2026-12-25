// Server sync adapter. The app keeps using localStorage exactly as before; this
// mirrors its keys to PostgreSQL. It never changes any calculation or screen.
(() => {
  'use strict';
  const boot = __BOOT__;
  const TENANT = __TENANT__;
  const CASHIER = __CASHIER__;
  // Tells the app it runs with a server, and whether this login is a cashier.
  window.KASIR = { cashier: CASHIER };
  const JSON_KEYS = ['pos_state', 'pos_cart_drafts', 'pos_deleted_drafts'];
  const KEYS = [...JSON_KEYS, 'pos_store', 'pos_cashier'];
  const META = 'pos_sync_meta';
  const set = Storage.prototype.setItem, remove = Storage.prototype.removeItem;
  let base = boot.version, synced = '', dirty = false, busy = false, timer = 0, delay = 2000, warned = false;

  const snapshot = () => Object.fromEntries(KEYS.map(k => {
    let v = localStorage.getItem(k);
    if (v !== null && JSON_KEYS.includes(k)) { try { v = JSON.parse(v); } catch (e) { v = null; } }
    return [k, v];
  }));
  // Key order and pos_state.updatedAt are not real changes.
  const stable = v => Array.isArray(v) ? v.map(stable)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  const canon = s => JSON.stringify(stable({ ...s, pos_state: s.pos_state && { ...s.pos_state, updatedAt: 0 } }));
  const saveMeta = () => { try { set.call(localStorage, META, JSON.stringify({ version: base, dirty, tenant: TENANT })); } catch (e) {} };
  const apply = state => {
    for (const k of KEYS) {
      const v = state[k];
      if (v == null) remove.call(localStorage, k);
      else set.call(localStorage, k, JSON_KEYS.includes(k) ? JSON.stringify(v) : v);
    }
  };
  const notify = message => typeof toast === 'function' && document.getElementById('toast') && toast(message);

  // Unsent local data that cannot be merged is downloaded in the app's own
  // backup format, so it can be restored from Pengaturan. Nothing is lost silently.
  function keepCopy(local, why = 'Data di server sudah diubah perangkat lain.') {
    const st = local.pos_state || {};
    const data = JSON.stringify({
      format: 'POS-MOBILE-BACKUP', version: 5, products: st.products || [], sales: st.sales || [],
      purchaseHistory: st.purchaseHistory || [], cartDrafts: local.pos_cart_drafts || [],
      deletedDrafts: local.pos_deleted_drafts || [],
      settings: { store: local.pos_store || 'Toko Sejahtera', cashier: local.pos_cashier || 'Admin' },
      exportedAt: new Date().toISOString()
    });
    try { set.call(localStorage, 'pos_sync_conflict', data); } catch (e) {}
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'pos-konflik-' + Date.now() + '.json';
    a.click();
    setTimeout(() => alert(why + ' Data terbaru dari server dimuat. '
      + 'Perubahan di perangkat ini yang belum terkirim disimpan sebagai file backup (pos-konflik-….json). '
      + 'Periksa dan catat ulang transaksi tersebut.'), 300);
  }

  function otherTenant() {
    try { const m = JSON.parse(localStorage.getItem(META)); return !!m && (m.tenant || 1) !== TENANT; } catch (e) { return false; }
  }

  function schedule(ms = 0) { clearTimeout(timer); timer = setTimeout(push, ms); }

  async function push() {
    if (busy || !dirty) return;
    // Another account signed in on this browser: these keys are no longer ours.
    if (otherTenant()) return location.reload();
    const state = snapshot(), sent = canon(state);
    if (sent === synced) { dirty = false; saveMeta(); return; }
    busy = true;
    try {
      const res = await fetch('/api/state', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Tenant': String(TENANT) },
        body: JSON.stringify({ baseVersion: base, state })
      });
      if (res.status === 409) {
        const remote = await getState();
        if (canon(remote.state) !== canon(snapshot())) keepCopy(snapshot());
        adopt(remote);
        return;
      }
      if (res.status === 403 && CASHIER) {
        const remote = await getState();
        keepCopy(snapshot(), 'Perubahan ini hanya boleh dilakukan pemilik toko.');
        adopt(remote);
        return;
      }
      if (res.status === 402) {
        notify('Masa aktif habis. Data hanya tersimpan di perangkat ini.');
        return;
      }
      if (res.status === 413) {
        notify('Data terlalu besar untuk dikirim ke server. Hubungi admin dan buat backup.');
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      base = (await res.json()).version;
      synced = sent;
      dirty = canon(snapshot()) !== sent;
      saveMeta();
      if (warned) notify('Data sudah tersinkron ke server');
      warned = false; delay = 2000;
      if (dirty) schedule();
    } catch (e) {
      if (!warned) notify('Server belum terhubung. Data tersimpan di perangkat dan akan dikirim ulang.');
      warned = true;
      schedule(delay); delay = Math.min(delay * 2, 30000);
    } finally { busy = false; }
  }

  async function getState() {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  // Load newer server data into the running app. The in-memory cart is kept.
  function adopt(remote) {
    apply(remote.state);
    base = remote.version; synced = canon(remote.state); dirty = false; saveMeta();
    const st = remote.state.pos_state;
    if (st) { products = st.products; sales = st.sales; purchaseHistory = st.purchaseHistory || []; }
    cartDrafts = remote.state.pos_cart_drafts || [];
    deletedDrafts = remote.state.pos_deleted_drafts || [];
    // Pages with typed-in form fields are not redrawn.
    if (!['products', 'purchases', 'settings'].includes(page)) render();
  }

  // Never swap data underneath an open dialog.
  const modalOpen = () => document.getElementById('modalback')?.classList.contains('show');
  async function pull() {
    if (document.hidden || dirty || busy || modalOpen()) return;
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      if (!res.ok || (await res.json()).version === base) return;
      const remote = await getState();
      if (!dirty && !busy && !modalOpen()) adopt(remote);
    } catch (e) {}
  }

  // Start-up: decide which copy is current before the app reads localStorage.
  try {
    let meta = null;
    try { meta = JSON.parse(localStorage.getItem(META)); } catch (e) {}
    // Never mix accounts: park the previous account's keys (restored when it returns).
    const owner = meta ? meta.tenant || 1 : TENANT;
    if (owner !== TENANT) {
      set.call(localStorage, 'pos_parked_' + owner, JSON.stringify({ data: snapshot(), meta }));
      KEYS.forEach(k => remove.call(localStorage, k));
      meta = null;
      const parked = JSON.parse(localStorage.getItem('pos_parked_' + TENANT));
      if (parked) { apply(parked.data); meta = parked.meta; remove.call(localStorage, 'pos_parked_' + TENANT); }
    }
    const local = snapshot();
    const unsent = local.pos_state && (!meta || meta.dirty);
    if (boot.version === 0) {
      dirty = !!local.pos_state;
    } else if (unsent && meta && meta.version === boot.version) {
      dirty = true; synced = canon(boot.state);
    } else {
      if (unsent && canon(local) !== canon(boot.state)) keepCopy(local);
      apply(boot.state); synced = canon(boot.state);
    }
    saveMeta();
  } catch (e) {
    // Without server data in localStorage the app must not push anything.
    setTimeout(() => alert('Data server tidak dapat dimuat ke browser (penyimpanan penuh/diblokir). Jangan bertransaksi; hubungi admin.'), 0);
    return;
  }

  const changed = (storage, key) => {
    if (storage !== localStorage || !KEYS.includes(key)) return;
    dirty = true; saveMeta(); schedule();
  };
  Storage.prototype.setItem = function (k, v) { set.call(this, k, v); changed(this, k); };
  Storage.prototype.removeItem = function (k) { remove.call(this, k); changed(this, k); };
  window.addEventListener('online', () => schedule());
  document.addEventListener('visibilitychange', pull);
  setInterval(pull, 5000);
  if (dirty) schedule();
})();
