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

## 3. Cek hasil

```
scripts/cek-deploy.sh https://nama.vercel.app nama-login
```

Semua baris harus `OK`. Di HP, cukup buka `/healthz` lalu login.

## 4. Pindahkan data dari versi lama (github.io)

Data tidak pindah sendiri karena alamatnya berbeda. Lakukan di **HP yang menyimpan data**, saat toko tutup:

1. Di aplikasi lama: **Pengaturan → Backup semua data**. Catat jumlah produk dan transaksi.
2. Pastikan file backup di bawah 4 MB. Lebih besar dari itu, pakai server Docker atau Render, bukan Vercel.
3. Buka alamat Vercel, login sebagai pemilik, lalu **Pengaturan → Pulihkan backup**. Data contoh akan diganti.
4. Tunggu label sinkron hilang, lalu cocokkan jumlah produk dan transaksi di perangkat lain.
5. Instal aplikasi dari alamat baru. Jangan hapus aplikasi lama sebelum semuanya cocok, dan jangan berjualan di keduanya.

Nomor WhatsApp pelanggan ikut dipulihkan, tetapi hanya di perangkat tempat Anda memulihkan.

## Jika gagal

| Gejala | Periksa |
| --- | --- |
| `/healthz` error 500 | Vercel → **Logs**. Pesan `DATABASE_URL ...` menjelaskan yang salah. Setelah mengubah variabel, **Redeploy**. |
| `password authentication failed` | Password database salah, atau karakter khusus belum di-URL-encode. |
| Error setelah lama tidak dipakai | Project Supabase Free dijeda; aktifkan lagi dari dashboard. |
| Login selalu ditolak | `POS_USER` dan `POS_PASSWORD` di Vercel (Production). |

## Batasan
- Paket gratis (Hobby) Vercel hanya untuk non-komersial. Untuk berjualan secara gratis, pakai [DEPLOY-GRATIS.md](DEPLOY-GRATIS.md).
- Satu kali simpan maksimal 4,5 MB (seluruh data toko dikirim sekaligus).
- Tiap perangkat yang terbuka mengecek server tiap 5 detik; ini memakan kuota invocation.
- Session pooler membatasi jumlah koneksi. Kalau banyak toko aktif, naikkan pool size di Supabase.
- Belum ada pembatasan percobaan login.
