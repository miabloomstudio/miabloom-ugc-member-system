MIABLOOM UGC PROMPT STUDIO — MEMBER AUTH

Isi paket:
- public/app.html: file UGC Prompt Studio asli, tidak diubah.
- public/login.html dan register.html: halaman masuk/daftar.
- public/admin.html: dashboard persetujuan member.
- src/worker.js: backend Cloudflare Worker.
- schema.sql: tabel D1.
- wrangler.toml: konfigurasi deploy.

PENTING:
1. Buat backup project Cloudflare yang sedang online sebelum deploy.
2. Buat database D1 bernama miabloom-members.
3. Jalankan schema.sql pada database D1.
4. Salin database_id ke wrangler.toml.
5. Database ID sudah diisi pada wrangler.toml. Set secret ADMIN_BOOTSTRAP_TOKEN dengan nilai acak panjang menggunakan `npx wrangler secret put ADMIN_BOOTSTRAP_TOKEN`.
6. Deploy Worker + assets dengan Wrangler. Pastikan folder `src` dan `public` tetap satu paket, dan `run_worker_first = true` tetap aktif agar perlindungan login dijalankan sebelum file aplikasi disajikan.
7. Buat admin satu kali dengan POST /api/admin/bootstrap, JSON: {"email":"miabloom314@gmail.com","password":"PASSWORD_ADMIN_MINIMAL_12_KARAKTER","token":"TOKEN_SETUP"}. Setelah berhasil, hapus secret ADMIN_BOOTSTRAP_TOKEN.
8. Login admin di `/login`; admin akan diarahkan ke `/admin`. Member yang disetujui akan diarahkan ke studio di `/`. Dashboard admin juga dapat dibuka langsung di `/admin`.

Jangan pernah membagikan token setup atau password. Konfigurasi ini masih perlu dipasang pada akun Cloudflare pemilik website; membuat paket lokal tidak otomatis mengubah website live.

Catatan: Database ID D1 sudah dimasukkan ke wrangler.toml berdasarkan ID yang diberikan. Jangan mengubah nama binding `DB` atau `ASSETS`.
Deployment MIABLOOM diperbarui
