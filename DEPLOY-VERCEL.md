# Deploy ke Vercel + Supabase

Vercel menjalankan `api/axum.rs` (runtime Rust, masih Beta). Supabase menyimpan database.

## 1. Supabase
1. Buat project baru, region **Singapore**. Simpan password database.
2. Klik **Connect → Session pooler**, salin URL (port **5432**), lalu tambahkan `?sslmode=require`.
   Jangan pakai Transaction pooler (6543): tidak cocok dengan prepared statement server ini.

Tabel dibuat otomatis saat aplikasi pertama dibuka. RLS aktif, jadi kunci `anon` tidak bisa membaca data.

## 2. Vercel
1. **Add New → Project**, impor repository ini. Biarkan pengaturan build apa adanya.
2. Isi **Environment Variables** (Production):

| Nama | Isi |
| --- | --- |
| `DATABASE_URL` | URL Session pooler. Karakter khusus di password harus di-URL-encode. |
| `POS_USER` | nama login pemilik |
| `POS_PASSWORD` | password pemilik, panjang dan unik |
| `POS_SIGNUP` | kosongkan; isi `1` untuk membuka pendaftaran |

Jangan memakai database produksi untuk Preview.

3. **Deploy**, lalu buka `/healthz` (harus `ok`), kemudian `/`.

## Memindahkan data
Di aplikasi lama: **Pengaturan → Backup semua data**. Di Vercel: **Pulihkan backup**.

## Batasan
- Paket gratis (Hobby) Vercel hanya untuk non-komersial. Untuk berjualan secara gratis, pakai [DEPLOY-GRATIS.md](DEPLOY-GRATIS.md).
- Satu kali simpan maksimal 4,5 MB (seluruh data toko dikirim sekaligus).
- Tiap perangkat yang terbuka mengecek server tiap 5 detik; ini memakan kuota invocation.
- Session pooler membatasi jumlah koneksi. Kalau banyak toko aktif, naikkan pool size di Supabase.
- Belum ada pembatasan percobaan login.
