// Fitur browser yang tidak ada di WebView Android, diganti dengan fitur HP.
(() => {
  const cap = window.Capacitor;
  if (!cap?.isNativePlatform?.()) return;
  const call = (plugin, method, options) => cap.nativePromise(plugin, method, options || {});
  const say = text => alert(text);

  // File (backup, CSV): tulis ke HP lalu buka menu Bagikan, termasuk "Simpan ke Drive".
  const blobs = new Map(), create = URL.createObjectURL.bind(URL), click = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = b => { const u = create(b); blobs.set(u, b); return u; };
  const base64 = buffer => { const b = new Uint8Array(buffer); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
  HTMLAnchorElement.prototype.click = function () {
    const blob = this.download && blobs.get(this.href), name = this.download;
    if (!blob) return click.call(this);
    blobs.delete(this.href);
    (async () => {
      try {
        const { uri } = await call('Filesystem', 'writeFile', { path: name, data: base64(await blob.arrayBuffer()), directory: 'CACHE' });
        await call('Share', 'share', { title: name, files: [uri], dialogTitle: 'Simpan ke Google Drive' });
      } catch (e) {
        if (!/cancel/i.test(e?.message || '')) say('File gagal disimpan: ' + (e?.message || e));
      }
    })();
  };

  // Printer Bluetooth klasik (SPP), dipakai kode cetak yang sudah ada lewat navigator.serial.
  const KEY = 'pos_android_printer';
  const port = address => ({
    open: async () => {}, close: async () => {},
    writable: { getWriter: () => ({
      write: async bytes => {
        try { await call('Printer', 'print', { address, data: base64(bytes.slice().buffer) }); }
        catch (e) { localStorage.removeItem(KEY); throw e; }
      },
      close: async () => {},
    }) },
  });
  Object.defineProperty(navigator, 'serial', { configurable: true, value: {
    getPorts: async () => localStorage.getItem(KEY) ? [port(localStorage.getItem(KEY))] : [],
    requestPort: async () => {
      const { devices } = await call('Printer', 'list');
      if (!devices.length) { say('Belum ada printer. Pasangkan dulu di Setelan Bluetooth HP.'); throw new Error('none'); }
      const n = devices.length === 1 ? 1 : Number(prompt('Pilih nomor printer:\n' + devices.map((d, i) => `${i + 1}. ${d.name}`).join('\n'), '1'));
      if (!devices[n - 1]) throw new Error('cancel');
      localStorage.setItem(KEY, devices[n - 1].address);
      return port(devices[n - 1].address);
    },
  } });

  addEventListener('DOMContentLoaded', () => {
    // Cetak sistem dan RawBT tidak jalan di WebView; label backup diperjelas.
    const tidy = () => document.querySelectorAll('button, a').forEach(el => {
      const t = el.firstChild;
      if (el.id === 'rawbtPrint' || el.textContent === 'Cetak / Simpan PDF') el.style.display = 'none';
      else if (t?.nodeValue === '↓ Backup semua data') t.nodeValue = '↓ Backup ke Google Drive';
      else if (t?.nodeValue === '↑ Pulihkan backup') t.nodeValue = '↑ Pulihkan dari Google Drive';
    });
    new MutationObserver(tidy).observe(document.body, { childList: true, subtree: true });
    tidy();
    // Getaran singkat saat aksi penting berhasil diketuk.
    document.addEventListener('click', e => {
      if (e.target.closest?.('.qty-save, #finishSaleButton')) navigator.vibrate?.(12);
    }, true);
    // Tombol kembali Android: tutup dialog, lalu ke Beranda, baru keluar.
    cap.Plugins.App?.addListener('backButton', () => {
      const modal = document.querySelector('#modalback.show');
      if (modal) modal.querySelector('.close')?.click();
      else if (window.page !== 'home') window.go('home');
      else call('App', 'exitApp');
    });
  });
})();
