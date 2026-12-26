# Panduan AI untuk Kasirku

Kasir untuk warung/toko: PWA (React + TypeScript di `web/`) dengan server opsional (Rust/Axum + PostgreSQL di `backend/`). Pengguna berbahasa Indonesia; teks aplikasi dan penjelasan ditulis dalam bahasa Indonesia yang sederhana.

## Dua cara tayang
- **GitHub Pages** (branch `gh-pages`): statis, data hanya di perangkat. Ini yang dipakai sehari-hari. Push ke `main` TIDAK memperbarui Pages.
- **Server** (`backend/`): login, akun kasir, sinkron antar perangkat. `web/dist/index.html` di-commit dan disematkan ke binary.

## Alur kerja
1. `git fetch` dulu. Sesi lain bisa mengubah repo bersamaan: gabungkan, jangan force push.
2. `cd web && npm ci && npm run build`, lalu commit `web/dist/index.html`.
3. `cd backend && DATABASE_URL=... cargo test`, lalu `cargo build`.
4. Jalankan `tests/e2e/*.py` (Playwright; env yang dibutuhkan tertulis di tiap berkas).
5. Publikasi Pages: `cd web && node pages.mjs <folder>`, salin isinya ke `gh-pages`, commit, push.
6. Pastikan build Pages berstatus `built` sebelum melaporkan selesai.

## Pola yang harus dijaga
- Jangan ubah fungsi, data tersimpan, atau tata letak yang sudah jalan tanpa diminta.
- `regression.py` membandingkan layar dan data dengan aplikasi HTML lama. Elemen fitur baru diberi atribut `data-new`.
- Daftar panjang memakai tinggi baris tetap (virtual list): jangan ubah tinggi baris lewat CSS.
- Gaya tambahan ditaruh di akhir `web/src/styles/refine.css`. Animasi 200–300 ms dan hormati reduced motion.
- `header` sticky: jangan pakai `overflow: hidden` pada `html`, `body`, atau `.app` (pakai `clip`).
- Halaman offline dari cache tidak boleh menimpa data perangkat (`backend/static/sync.js`, `sw.js`).
- Struk harus bisa dicetak lebih dari sekali: jangan tutup otomatis.
- Nomor WhatsApp pelanggan lokal per perangkat/akun (`web/src/whatsapp.tsx`); ikut backup, tidak tersinkron.
- Cetak: Android lewat Web Serial/BLE atau RawBT; iPhone butuh Bluefy (BLE) atau menu Bagikan.
- Jangan menyimpan token, password, atau data pelanggan di repo.

## Cara melapor
Singkat, mulai dari hasil. Sebutkan dengan jujur apa yang belum diuji di perangkat asli.

## Rencana berikutnya
Lihat `docs/persiapan-jual.md`. Prioritas: batal/retur transaksi, toko baru tanpa data contoh, uji coba di toko asli.
