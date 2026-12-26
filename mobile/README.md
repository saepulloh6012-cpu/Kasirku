# Kasirku Android

Sekali saja: salin `mobile/android-workflow.yml` ke `.github/workflows/android.yml` lewat situs GitHub. Setelah itu APK dibuat otomatis oleh GitHub Actions (**Actions → APK Android → Artifacts**). Isinya build `web/` yang sama, data di HP.

- Backup: Pengaturan → Backup ke Google Drive → pilih Drive. Pindah HP: pasang APK → Pulihkan dari Google Drive.
- Printer: pasangkan di Setelan Bluetooth HP dulu (printer Bluetooth klasik/SPP).
- Tanda tangan: secret `KEYSTORE_BASE64` dan `KEYSTORE_PASSWORD` (PKCS12, alias `kasirku`). Simpan kuncinya; jangan commit.
