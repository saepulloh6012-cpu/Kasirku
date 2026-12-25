# Kasirku

POS mobile dengan backend Rust (Axum) + PostgreSQL.

## Arsitektur

- `web/`: frontend React + TypeScript + Tailwind. UI, alur, dan semua kalkulasi ada di sini.
  `npm ci && npm run build` menghasilkan `web/dist/index.html` (satu file, ikut di-commit).
- `pos-mobile-v15-3-qty-first.html`: versi lama, disimpan sebagai pembanding tes. Tidak disajikan lagi.
- `backend/`: server Axum. `web/dist/index.html` ditanam saat build dan dikirim dengan tambahan `static/sync.js`.
- `sync.js` menyalin data `localStorage` aplikasi ke PostgreSQL secara atomik.

## Menjalankan (Docker)

```bash
cp .env.example .env   # isi password
docker compose up -d --build
```

Buka http://localhost:8080 dan masuk dengan `POS_USER` / `POS_PASSWORD`.

Untuk akses dari ponsel atau jaringan lain, pasang reverse proxy **HTTPS** di depannya.
Basic Auth tanpa HTTPS tidak aman, dan kamera barcode hanya aktif di HTTPS atau localhost.

## Tanpa Docker

```bash
cd backend
DATABASE_URL=postgres://user:pass@localhost/pos POS_USER=kasir POS_PASSWORD=... cargo run --release
```

`BIND_ADDR` default `127.0.0.1:8080`. Skema database dibuat otomatis.

## Multi-tenant (tahap 1)

`POS_SIGNUP=1` membuka `/daftar`; tiap akun mendapat data terpisah dan trial 30 hari.
Setelah habis, data tetap bisa dibaca tetapi server menolak simpanan baru (402).
Akun `POS_USER` memegang data lama dan tidak kedaluwarsa. **Backup database sebelum upgrade.**

## Akun kasir (Pro)

Pemilik membuat akun di **Pengaturan → Akun kasir**. Kasir bisa berjualan, menerima piutang, dan mengelola draft;
server menolak perubahan produk, stok masuk, dan transaksi lama. Tersedia untuk akun `POS_USER` dan paket
`pro`/`enterprise` (`UPDATE accounts SET plan = 'pro' WHERE username = '...'`).

Batasan: data modal tetap terkirim ke perangkat kasir (hanya disembunyikan di layar), server tidak menghitung ulang
harga jual kasir, dan untuk ganti akun browser harus ditutup (Basic Auth). Riwayat tutup kas disimpan per perangkat.
**Backup database sebelum upgrade.**

## Cetak struk thermal

Di layar struk, pilih kertas **58 mm** atau **80 mm** (tersimpan per perangkat), lalu **Cetak / Simpan PDF**.
Pasang printer lewat driver atau layanan cetak di sistem operasi. Di dialog cetak, pilih printer tersebut,
margin **Tidak ada**, skala **100%**, dan matikan header/footer.

## Impor CSV produk

Produk dengan SKU yang sama diperbarui. Kolom yang tidak ada atau sel kosong tidak mengubah modal, stok,
dan kategori produk lama; isi `0` untuk mengosongkan modal atau stok.

## Memindahkan data lama

1. Di aplikasi lama: Pengaturan → **Backup semua data**.
2. Di aplikasi baru: Pengaturan → **Pulihkan backup**.

## API

| Method | Path | Fungsi |
|---|---|---|
| GET | `/healthz` | cek server dan database (tanpa login) |
| GET | `/api/version` | versi data |
| GET | `/api/state` | seluruh data |
| PUT | `/api/state` | `{baseVersion, state}`; 409 bila versi usang, 422 bila bentuk data salah |

## Batasan

- Dirancang untuk **satu kasir aktif pada satu waktu**. Perangkat lain tersegarkan otomatis, tetapi
  bila dua perangkat menyimpan bersamaan, yang terlambat ditolak. Datanya diunduh sebagai file
  backup dan **harus dicatat ulang**; tidak digabung otomatis.
- Kalkulasi dan stok dihitung di browser, bukan divalidasi ulang di server.
- Peran hanya pemilik dan kasir; belum ada audit log atau pembatasan percobaan login.
- Kapasitas data tetap dibatasi `localStorage` browser (sekitar 5 MB).
- Saat server mati, halaman yang sudah terbuka tetap bisa bertransaksi, tetapi tidak bisa dimuat ulang.

## Backup database

```bash
docker compose exec db pg_dump -U pos pos > pos.sql
```

## Tes

```bash
cd backend && DATABASE_URL=... cargo test          # kontrak API
cargo build
cd .. && DATABASE_URL=... python3 tests/e2e/regression.py   # MENGOSONGKAN database tersebut
```

Setelah mengubah `web/src`, jalankan `npm run build` di `web/` sebelum `cargo build`.

`python3 tests/e2e/fixes.py` menguji perbaikan bug, dan `python3 tests/e2e/edges.py` membandingkan
versi lama dengan React untuk validasi, keyboard, dan daftar panjang (keduanya tanpa server).

Gunakan database khusus tes. Tes regresi membutuhkan Playwright (Chromium) dan `psql`.

## Vercel + Supabase

Gratis: [DEPLOY-GRATIS.md](DEPLOY-GRATIS.md). Vercel (gratis hanya non-komersial): [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md).

## PWA dan offline

Jalankan lewat server dengan HTTPS, buka sekali saat online, lalu pilih "Instal aplikasi" di Chrome. Halaman tersimpan untuk dipakai offline; transaksi dikirim saat aplikasi terbuka dan tersambung. Penjualan offline digabung otomatis dengan data server. Konflik lain (edit produk, piutang, stok masuk, draft) disimpan sebagai file backup. Jangan hapus data situs sebelum status offline/menunggu sinkron hilang.

## Impor master data toko

Dari spreadsheet: **File → Download → CSV**, lalu **Produk → Import**. Kolom yang dikenali: Kode Item, Nama Item,
Jenis, Merek, Rak, Satuan, Harga Pokok, Harga Jual, Keterangan, Stok (opsional). Barang berharga jual 0 dilewati.
