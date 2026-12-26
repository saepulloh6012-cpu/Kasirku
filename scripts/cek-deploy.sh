#!/usr/bin/env bash
# Cek hasil deploy. Pakai: scripts/cek-deploy.sh https://nama.vercel.app nama-login
# Password ditanyakan (tidak tersimpan di riwayat terminal). Hanya membaca, tidak mengubah data.
set -u
URL=${1:?alamat aplikasi, contoh https://nama.vercel.app}; URL=${URL%/}
USER_NAME=${2:?nama login pemilik (POS_USER)}
if [ -z "${POS_PASSWORD:-}" ]; then read -rsp "Password: " POS_PASSWORD; echo; fi
fail=0
code() { curl -s -o /dev/null -m 90 -w '%{http_code}' "$@"; }
check() { if [ "$2" = "$3" ]; then echo "OK     $1"; else echo "GAGAL  $1 (HTTP $3)"; fail=1; fi; }
# Password lewat stdin agar tidak terlihat di daftar proses.
login() { printf 'user = "%s:%s"\n' "$USER_NAME" "${POS_PASSWORD//\"/\\\"}" | code -K - "$URL$1"; }

check "server dan database (/healthz)" 200 "$(code "$URL/healthz")"
check "tanpa login ditolak"            401 "$(code "$URL/api/state")"
check "login pemilik"                  200 "$(login /)"
check "data bisa dibaca"               200 "$(login /api/state)"
check "manifest (instal aplikasi)"     200 "$(code "$URL/manifest.webmanifest")"
check "mode offline (sw.js)"           200 "$(code "$URL/sw.js")"
[ $fail = 0 ] && echo "Siap dipakai." || echo "Lihat bagian 'Jika gagal' di DEPLOY-VERCEL.md."
exit $fail
