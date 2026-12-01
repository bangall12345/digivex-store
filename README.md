# DIGIVEX STORE

Toko top-up (HTML/CSS/JS + Supabase + Midtrans). Pembeli bisa checkout **tanpa login**; login hanya opsional.

## Struktur
- Root: `index.html`, `login.html`, `admin.html`, `components.html`, `style.css`, `script.js`, `supabase-config.js`, `service-worker.js`, `manifest.json`, `assets/`
- `supabase/sql/` — migrasi database, jalankan berurutan (01 → 08). `09` hanya saat go-live.
- `supabase/functions/` — Edge Function `create-payment` dan `midtrans-webhook`.

> Bila hosting menyajikan seluruh repo dari root (mis. GitHub Pages), folder `supabase/` ikut bisa diunduh. Itu bukan rahasia (keamanan ada di RLS), tapi lebih rapi bila yang dideploy hanya file web di root.

## Pasang dari nol
1. Backup database. Cocokkan URL & publishable key di `supabase-config.js` (Settings > API).
2. SQL Editor: jalankan `supabase/sql/01` … `08` berurutan.
3. Buat akun admin di Authentication > Users, lalu `insert into public.user_roles (user_id, role) values ('<UUID>', 'admin');`
4. Buka `admin.html`, login, daftarkan TOTP (wajib; database juga mewajibkan MFA setelah `08`).
5. Edge Function: `supabase secrets set MIDTRANS_SERVER_KEY=... MIDTRANS_IS_PRODUCTION=false ALLOWED_ORIGIN=https://domainmu`, lalu `supabase functions deploy create-payment` dan `supabase functions deploy midtrans-webhook`.
6. Midtrans (sandbox) > Notification URL: `https://<project>.supabase.co/functions/v1/midtrans-webhook`.
7. Uji pembelian tamu & login sampai pesanan otomatis `Sukses`. Baru jalankan `09-go-live-lock-manual-success.sql` dan ganti ke kunci produksi (`MIDTRANS_IS_PRODUCTION=true`).

## Pengaturan di Dashboard Supabase (tidak bisa lewat kode)
- Authentication: aktifkan konfirmasi email, CAPTCHA (Turnstile/hCaptcha), minimum password ≥ 10.
- Auth > Multi-Factor: pastikan TOTP aktif.
- Database > Extensions: `pg_cron` (opsional) untuk menjadwalkan `expire_stale_orders()` (contoh ada di `08`).

## Keamanan — ringkas
- Hanya publishable key di browser. `service_role` & server key Midtrans hanya sebagai secret Edge Function.
- Harga/modal selalu dari database (`create_guest_order`); pesanan tamu dibuka dengan `id + token` rahasia; ada batas per WA dan per IP (hash).
- Webhook memverifikasi signature SHA-512 dan nominal; `create-payment` memverifikasi token tamu atau pemilik login.
- RLS aktif di orders, products, profiles, user_roles, chat_messages. Bucket foto tidak bisa di-list publik. Admin = role `admin` + MFA (aal2).
- CSP dipasang lewat `<meta>` di 3 halaman. `script-src` masih butuh `'unsafe-inline'` karena ada handler/skrip inline.

## Yang masih manual
- **SRI untuk supabase-js** (versi sudah dikunci 2.119.2). Hitung hash lalu tambahkan `integrity="sha384-..." crossorigin="anonymous"` pada tag `<script>` di `index.html`, `login.html`, `admin.html`:
  `curl -s https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2 | openssl dgst -sha384 -binary | openssl base64 -A`
- Halaman invoice tamu memakai token di tautan; jangan dibagikan ke orang lain.
- Pola ID tujuan saat ini hanya angka (cocok untuk game ID). Untuk Steam/Roblox/pulsa, ubah regex di `create_guest_order`.
