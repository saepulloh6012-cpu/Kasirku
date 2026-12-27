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
  window.KASIR_TENANT = TENANT;
  const set = Storage.prototype.setItem, remove = Storage.prototype.removeItem;
  let base = boot.version, synced = '', hash = null, mark = null, dirty = false, busy = false, timer = 0, delay = 2000, warned = false;

  const snapshot = () => Object.fromEntries(KEYS.map(k => {
    let v = localStorage.getItem(k);
    if (v !== null && JSON_KEYS.includes(k)) { try { v = JSON.parse(v); } catch (e) { v = null; } }
    return [k, v];
  }));
  // Key order and pos_state.updatedAt are not real changes.
  const stable = v => Array.isArray(v) ? v.map(stable)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  const canon = s => JSON.stringify(stable({ ...s, pos_state: s.pos_state && { ...s.pos_state, updatedAt: 0 } }));
  const saveMeta = () => { try { set.call(localStorage, META, JSON.stringify({ version: base, dirty, tenant: TENANT, hash, mark })); } catch (e) {} };
  // Ringkasan data terakhir yang pasti ada di server, untuk menggabungkan transaksi offline.
  const digest = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) + ':' + s.length; };
  const confirmed = state => {
    synced = canon(state); hash = digest(synced); mark = state.pos_state?.sales?.[0]?.id ?? null;
  };
  const restock = (products, sales, sign) => products.map(p => {
    if (p.unlimited) return p;
    const qty = sales.flatMap(s => s.items || []).reduce((n, i) => String(i.id) === String(p.id) ? n + Number(i.qty) : n, 0);
    return qty ? { ...p, stock: Math.round((p.stock + sign * qty) * 12) / 12 } : p;
  });
  // Jika sejak sinkron terakhir perangkat ini HANYA menambah penjualan, tambahkan ke data server
  // (sekali per ID). Perubahan lain mengembalikan null dan memakai salinan backup seperti biasa.
  function merge(local, remote) {
    const mine = local.pos_state, theirs = remote.pos_state;
    if (!hash || !mine?.sales || !theirs?.sales) return null;
    const n = mark === null ? mine.sales.length : mine.sales.findIndex(s => s.id === mark);
    if (n < 0) return null;
    const fresh = mine.sales.slice(0, n);
    const before = { ...local, pos_state: { ...mine, sales: mine.sales.slice(n), products: restock(mine.products, fresh, 1) } };
    if (digest(canon(before)) !== hash) return null;
    const have = new Set(theirs.sales.map(s => s.id)), add = fresh.filter(s => !have.has(s.id));
    return { ...remote, pos_state: { ...theirs, sales: [...add, ...theirs.sales], products: restock(theirs.products, add, -1) } };
  }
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

  // Indikator kecil; hanya muncul saat offline atau ada data yang belum terkirim.
  let badge, hide = 0, offline = !navigator.onLine || !!window.KASIR_CACHED;
  function status() {
    if (!document.body) return;
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'netStatus'; badge.setAttribute('role', 'status');
      badge.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 4px);left:50%;transform:translateX(-50%);z-index:9999;pointer-events:none;padding:2px 10px;border-radius:99px;font:600 11px sans-serif;color:#fff;white-space:nowrap';
      badge.hidden = true;
      document.body.appendChild(badge);
    }
    const down = offline || !navigator.onLine;
    const text = down ? (dirty ? 'Offline · tersimpan di perangkat' : 'Offline') : dirty ? 'Online · menunggu sinkron' : '';
    clearTimeout(hide);
    if (text) { badge.textContent = text; badge.style.background = down ? '#a14b12' : '#0b7658'; badge.hidden = false; }
    else if (!badge.hidden) { badge.textContent = 'Online · tersinkron'; badge.style.background = '#0b7658'; hide = setTimeout(() => { badge.hidden = true; }, 2000); }
  }

  function schedule(ms = 0) { clearTimeout(timer); timer = setTimeout(push, ms); }

  async function push() {
    if (busy || !dirty) return;
    // Another account signed in on this browser: these keys are no longer ours.
    if (otherTenant()) return location.reload();
    const state = snapshot(), sent = canon(state);
    if (sent === synced) { dirty = false; saveMeta(); status(); return; }
    busy = true;
    try {
      const res = await fetch('/api/state', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Tenant': String(TENANT) },
        body: JSON.stringify({ baseVersion: base, state })
      });
      offline = false;
      if (res.status === 409) {
        const remote = await getState(), local = snapshot();
        const merged = merge(local, remote.state);
        if (!merged && canon(remote.state) !== canon(local)) keepCopy(local);
        adopt(remote);
        if (merged && canon(merged) !== synced) { apply(merged); refresh(merged); dirty = true; saveMeta(); schedule(); }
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
      confirmed(state);
      dirty = canon(snapshot()) !== sent;
      saveMeta();
      if (warned) notify('Data sudah tersinkron ke server');
      warned = false; delay = 2000;
      if (dirty) schedule();
    } catch (e) {
      offline = e instanceof TypeError;
      if (!warned) notify('Server belum terhubung. Data tersimpan di perangkat dan akan dikirim ulang.');
      warned = true;
      schedule(delay); delay = Math.min(delay * 2, 30000);
    } finally { busy = false; status(); }
  }

  async function getState() {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  // Load newer server data into the running app. The in-memory cart is kept.
  function adopt(remote) {
    apply(remote.state);
    base = remote.version; confirmed(remote.state); dirty = false; saveMeta();
    refresh(remote.state);
  }
  function refresh(state) {
    const st = state.pos_state;
    if (st) { products = st.products; sales = st.sales; purchaseHistory = st.purchaseHistory || []; }
    cartDrafts = state.pos_cart_drafts || [];
    deletedDrafts = state.pos_deleted_drafts || [];
    // Pages with typed-in form fields are not redrawn.
    if (!['products', 'purchases', 'settings'].includes(page)) render();
  }

  // Never swap data underneath an open dialog.
  const modalOpen = () => document.getElementById('modalback')?.classList.contains('show');
  async function pull() {
    status();
    if (document.hidden || dirty || busy || modalOpen()) return;
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      offline = false; status();
      if (!res.ok || (await res.json()).version === base) return;
      const remote = await getState();
      if (!dirty && !busy && !modalOpen()) adopt(remote);
    } catch (e) { offline = true; status(); }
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
    hash = meta?.hash ?? null; mark = meta?.mark ?? null;
    if (window.KASIR_CACHED && meta && local.pos_state) {
      // Halaman dari cache (offline): data perangkat lebih baru daripada isi halaman.
      base = meta.version; dirty = !!meta.dirty; synced = dirty ? '' : canon(local);
    } else if (boot.version === 0) {
      dirty = !!local.pos_state;
    } else if (unsent && meta && meta.version === boot.version) {
      dirty = true; synced = canon(boot.state);
    } else {
      const merged = unsent ? merge(local, boot.state) : null;
      if (unsent && !merged && canon(local) !== canon(boot.state)) keepCopy(local);
      apply(merged || boot.state); confirmed(boot.state);
      dirty = !!merged && canon(merged) !== synced;
    }
    saveMeta();
  } catch (e) {
    // Without server data in localStorage the app must not push anything.
    setTimeout(() => alert('Data server tidak dapat dimuat ke browser (penyimpanan penuh/diblokir). Jangan bertransaksi; hubungi admin.'), 0);
    return;
  }

  const changed = (storage, key) => {
    if (storage !== localStorage || !KEYS.includes(key)) return;
    dirty = true; saveMeta(); status(); schedule();
  };
  Storage.prototype.setItem = function (k, v) { set.call(this, k, v); changed(this, k); };
  Storage.prototype.removeItem = function (k) { remove.call(this, k); changed(this, k); };
  window.addEventListener('online', () => { offline = false; status(); schedule(); pull(); });
  window.addEventListener('offline', status);
  // Tab/jendela lain menyimpan: segarkan memori agar tab ini tidak menimpanya.
  window.addEventListener('storage', e => {
    if (e.storageArea !== localStorage || otherTenant()) return;
    if (KEYS.includes(e.key)) refresh(snapshot());
    else if (e.key === META && e.newValue) {
      const m = JSON.parse(e.newValue);
      base = m.version; dirty = m.dirty; hash = m.hash; mark = m.mark;
      if (!dirty) synced = canon(snapshot());
      status();
    }
  });
  document.addEventListener('DOMContentLoaded', status);
  setTimeout(status);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg =>
      setInterval(() => reg.update().catch(() => {}), 3600000)).catch(() => {});
    navigator.storage?.persist?.().catch(() => {}); // minta data offline tidak dihapus browser
  }
  document.addEventListener('visibilitychange', pull);
  setInterval(pull, 5000);
  if (dirty) schedule();
})();
