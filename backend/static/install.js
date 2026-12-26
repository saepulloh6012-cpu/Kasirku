// Posisi ketukan terakhir, agar dialog muncul dari tombol yang diketuk.
addEventListener('pointerdown', e => {
  document.documentElement.style.setProperty('--tap-x', e.clientX + 'px');
  document.documentElement.style.setProperty('--tap-y', e.clientY + 'px');
}, { capture: true, passive: true });

// Tanda versi baru. Tidak memuat ulang sendiri agar transaksi tidak terganggu.
(() => {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  let had = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!had) { had = true; return; } // pemasangan pertama, bukan pembaruan
    if (document.getElementById('updateNotice') || !document.body) return;
    const b = document.createElement('button');
    b.id = 'updateNotice'; b.type = 'button'; b.textContent = 'Versi baru tersedia · Ketuk untuk memperbarui';
    b.style.cssText = 'position:fixed;left:12px;right:12px;margin:0 auto;max-width:420px;bottom:calc(env(safe-area-inset-bottom,0px) + 140px);z-index:16;border:0;border-radius:99px;min-height:44px;padding:0 16px;background:#0b7658;color:#fff;font:600 13px sans-serif;box-shadow:0 4px 14px #0004';
    b.onclick = () => {
      if (window.cart?.length && !confirm('Keranjang yang belum dibayar akan dikosongkan. Perbarui sekarang?')) return;
      location.reload();
    };
    document.body.appendChild(b);
  });
  const check = () => sw.getRegistration().then(r => r?.update()).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 900000);
})();

// Tombol "Instal aplikasi". Android memakai dialog bawaan; iPhone/iPad hanya bisa lewat menu Bagikan.
(() => {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const KEY = 'pos_install_hidden';
  let prompt = null, box = null, hidden = false;
  try { hidden = !!sessionStorage.getItem(KEY); } catch (e) {}
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; });
  addEventListener('appinstalled', () => { hidden = true; });

  async function install() {
    if (prompt) { const p = prompt; prompt = null; p.prompt(); return; }
    alert('Instal di iPhone/iPad:\n\n1. Unduh backup dulu (Pengaturan), karena aplikasi di layar utama menyimpan data terpisah dari Safari.\n'
      + '2. Di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas).\n3. Pilih "Tambahkan ke Layar Utama", lalu "Tambah".\n'
      + '4. Buka Kasirku dari layar utama. Jika data kosong, pulihkan backup tadi.');
  }
  const button = (text, label, style, onclick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.onclick = onclick;
    b.style.cssText = 'border:0;background:#0b7658;color:#fff;font:600 13px sans-serif;min-height:40px;' + style;
    return b;
  };
  addEventListener('DOMContentLoaded', () => {
    box = document.createElement('div');
    box.id = 'installBox'; box.hidden = true;
    box.style.cssText = 'position:fixed;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 88px);z-index:15;box-shadow:0 4px 14px #0004;border-radius:99px;overflow:hidden';
    box.append(button('Instal aplikasi', 'Instal aplikasi', 'padding:0 6px 0 16px', install),
      button('×', 'Tutup', 'padding:0 14px', () => { hidden = true; box.hidden = true; try { sessionStorage.setItem(KEY, '1'); } catch (e) {} }));
    document.body.appendChild(box);
    // Hanya di Beranda dan saat tidak ada dialog, agar tidak menutupi tombol kasir.
    setInterval(() => {
      box.hidden = hidden || !(prompt || ios) || window.page !== 'home' || !!document.getElementById('modalback')?.classList.contains('show');
    }, 500);
  });
})();
