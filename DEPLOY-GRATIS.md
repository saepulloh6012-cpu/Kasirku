# Deploy gratis: Render + Supabase

Tidak perlu paket berbayar. Pilih selalu **Free**; kalau diminta upgrade atau kartu, berhenti dulu.

## Supabase (database)
1. New project, plan **Free**, region **Singapore**.
2. **Connect → Session pooler** (port 5432), salin URL, tambahkan `?sslmode=require`.

## Render (aplikasi)
1. **New → Blueprint**, hubungkan repository ini. `render.yaml` sudah memakai `plan: free`.
2. Isi `DATABASE_URL`, `POS_USER`, `POS_PASSWORD`. `POS_SIGNUP` kosong (isi `1` untuk membuka pendaftaran).
3. Deploy, lalu buka `/healthz` (harus `ok`), kemudian `/`.

## Batasan paket gratis
- Render tidur setelah 15 menit tanpa pengunjung; bangunnya sekitar 1 menit. Buka aplikasi sebelum toko mulai.
- Render menyatakan paket Free bukan untuk produksi dan bisa di-restart kapan saja.
- Jam gratis Render 750 per bulan per workspace.
- Supabase Free: 500 MB, dijeda setelah sekitar seminggu tanpa aktivitas (bisa dilanjutkan dari dashboard),
  tanpa backup otomatis. **Unduh backup dari aplikasi secara rutin.**
