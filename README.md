# Tracer Study Politeknik TEDC

Monorepo npm workspaces sesuai skill `tracer-study-system`: `apps/api` (NestJS 10 + Prisma 5 + MySQL), `apps/web` (React 18 + Vite + Tailwind, token dari `mintlify-DESIGN.md`), `packages/shared` (enum status & kode error).

## Menjalankan

```
npm install
npm run build:shared
cp apps/api/.env.example apps/api/.env      # sesuaikan DATABASE_URL & JWT_ACCESS_SECRET
npm run db:migrate                           # buat tabel
npm run db:seed                              # data contoh
npm start                                    # web + API di http://localhost:3000 (API di /api/v1)
```

`npm start` (sama dengan `npm run dev`) menyalakan semuanya dengan urutan:
1. MySQL XAMPP (`C:\xampp`, ubah lewat env `XAMPP_DIR`) bila port 3306 belum hidup.
2. Mematikan server Tracer lama yang masih memegang port 3000. Port yang dipegang aplikasi lain tidak disentuh; skrip berhenti dan menampilkan PID-nya.
3. `prisma migrate deploy`, lalu build `packages/shared`.
4. API NestJS di port 3000. Proses yang sama menyajikan web lewat Vite middleware (HMR tetap jalan), jadi web dan API satu port dan satu origin.

Ctrl+C mematikan aplikasi. Perubahan di `apps/api/src` me-restart proses (Vite ikut dimuat ulang); perubahan di `apps/web` cukup HMR.

Produksi, tetap satu port:

```
npm run build          # shared + web (apps/web/dist) + API
npm run start:prod     # NODE_ENV=production: API menyajikan apps/web/dist, rute SPA jatuh ke index.html
```

Set `WEB_URL` di `.env` ke alamat publik aplikasi (dipakai untuk tautan di email/WA). `WEB_DIR` opsional bila folder web tidak di `apps/web`.

XAMPP MariaDB 10.4: `explicit_defaults_for_timestamp=1` wajib di `[mysqld]` `my.ini`. Tanpa itu kolom `TIMESTAMP` pertama tiap tabel diam-diam diberi `ON UPDATE CURRENT_TIMESTAMP` (mis. `refresh_tokens.expires_at` berubah tiap update). MySQL 8 sudah begitu secara default.

Tes unit: `npm test -w @tracer/api` (state machine lamaran, kalkulator IKU, logika kondisi kuesioner).

## Akun contoh (seed)

Kata sandi semua akun contoh = `SEED_DEMO_PASSWORD` di `.env`.

| Peran | Login | Keadaan |
|---|---|---|
| Alumni | `2021550001` | belum mengisi tracer, job portal terkunci |
| Alumni | `2021570002` | sudah mengisi, punya lamaran |
| Perusahaan | `hr@mitra.contoh.id` | terverifikasi, 2 lowongan |
| Perusahaan | `pic@pengaju.contoh.id` | menunggu verifikasi |
| Admin tracer | `admin.tracer@contoh.ac.id` | scope universitas |
| Admin tracer | `admin.informatika@contoh.ac.id` | scope prodi Informatika |

## Yang sudah jalan

- Auth: JWT 15 menit + refresh token httpOnly dirotasi, deteksi pemakaian ulang mencabut seluruh keluarga token, kunci 15 menit setelah 5 gagal, rate limit login per IP+username.
- Guard berantai: JWT → status akun → peran → `TracerCompletedGuard` / `CompanyApprovedGuard`. Scope admin diterapkan di query.
- Kuesioner (C2): autosave per perubahan, status `belum_mengisi → sedang_mengisi → selesai`, kondisi tampil divalidasi server, jawaban tersembunyi dihapus saat submit, prefill dari riwayat karier, entri karier + snapshot IKU 1 ditulis saat submit. Buka ulang oleh admin (C4) dengan alasan + audit.
- Riwayat karier (F2) tanpa menimpa; IKU 1 dihitung dari `settings` + UMP.
- Perusahaan (D1–D2): daftar, lengkapi, ajukan, approve/reject (alasan wajib)/suspend (menutup loker, memberi tahu pelamar)/restore. Hanya admin scope universitas.
- Lowongan & ATS (E1–E3): draf/tayang/tutup, kualifikasi terkunci bila ada pelamar, lamar dengan cek profil minimum, auto `reviewed`, wawancara wajib jadwal + konfirmasi alumni, status final terkunci, kuota menutup loker, `hired` → alumni mengonfirmasi entri karier.
- Monitoring admin (C3): response rate & capaian IKU 1 per prodi dihitung di SQL.

## Tambahan tahap 2

Impor Excel/CSV, generate akun & aktivasi (OTP, persetujuan UU PDP), lupa/reset sandi, 2FA TOTP (wajib super admin), editor kuesioner & periode, pengingat + kampanye, email/WA via antrean (`storage/outbox.log` bila SMTP/WA belum diisi), unggah dokumen (signed URL), talent search & undangan, chat Socket.IO + laporan pesan, ekspor Kemdiktisaintek berversi, panel super admin, laporan G1, hak data pribadi, job terjadwal. `REDIS_URL` kosong = antrean & scheduler jalan di proses API; isi untuk BullMQ + `npm run start:worker -w @tracer/api`.

Akun super admin seed wajib mengaktifkan 2FA saat masuk pertama.

## Tahap 3

- Fitur tarik data PDDikti dihapus (endpoint, job terjadwal, menu integrasi). Data alumni masuk lewat impor Excel/CSV. Migrasi `20261103090000_remove_pddikti_sync` menghapus tabel `api_integrations` dan `sync_logs`, kolom `alumni.pddikti_id`, dan nilai `pddikti` pada `import_batches.source`. Kode prodi PDDikti (`study_programs.pddikti_code`) dan kode PT di pengaturan tetap ada karena dipakai ekspor Kemdiktisaintek.
- Palet biru (`#0C8ECA` isian, `#0A6FA3` tombol/teks, `#075985` teks di latar muda) untuk semua halaman, terang dan gelap.
- Beranda publik di `/` dengan kartu masuk dan ringkasan statistik semua angkatan; halaman masuk baru.
- Statistik publik `/statistik?tahun=semua|YYYY` (API `GET /public/stats`): hanya agregat seluruh kampus (alumni, responden, tingkat respons, bekerja/wiraswasta, perusahaan mitra, progres per prodi). Tanpa data pribadi.
- Dasbor statistik admin `/admin/statistik` (API `GET /admin/stats/dashboard?tahun=`), halaman awal admin tracer dan super admin: ringkasan, kegiatan responden (donat), tren per tahun lulus, masa tunggu, keselarasan bidang, rentang gaji, perusahaan & lowongan, status lamaran, bidang industri, capaian per prodi, progres pengisian.
- Admin jurusan hanya melihat jurusan dalam cakupannya. Angka perusahaan untuk mereka dihitung dari lowongan yang menyasar prodinya dan lamaran alumninya; jumlah pendaftar perusahaan & bidang industri hanya untuk admin universitas dan super admin.
- Tanpa fakultas: Politeknik TEDC hanya punya jurusan (= program studi). Migrasi `20261103120000_remove_faculties` menghapus tabel `faculties`, kolom `faculty_id`, dan cakupan admin `fakultas` (cakupan fakultas lama otomatis diubah menjadi cakupan per jurusan di bawahnya). Cakupan admin: universitas atau jurusan. Master data super admin: tab "Jurusan".

## Instrumen Kemdiktisaintek & dua format ekspor

- Kuesioner seed = instrumen resmi **Periode Pelaporan 2027 (Lulusan 2026)** dari laman panduan form tracerstudy.kemdiktisaintek.go.id: 94 isian berkode (F8, F502, F505, F5A0–F5A2, F1101, F5B–F5E, F14, F15, F301–F303, F4xx, F6, F7, F7A, F1001, F16xx, F1201, F18A–F18D, F1761–F1782, F21–F37) + 1 pertanyaan tambahan kampus. Definisi tunggal di `apps/api/prisma/kemdikti-instrument.ts`; kuesioner dan pemetaan ekspor dibuat dari file itu.
- Nilai opsi = kode resmi. Kode yang sama boleh muncul di bagian bekerja, wirausaha, dan studi lanjut (migrasi `20261103140000_question_code_not_unique`); syarat tampil memastikan hanya satu yang terisi.
- Riwayat karier & IKU 1 membaca kode: F8 `1/3/4/5` → bekerja/wiraswasta/studi lanjut/mencari kerja (`2` belum memungkinkan bekerja tidak membuat riwayat karier), F502 bulan → tanggal mulai = tanggal lulus + F502, F505 rupiah → gaji + rentang gaji master, F14 `1–2/3/4–5` → keselarasan tinggi/sedang/rendah.
- Ekspor "Data tracer study" punya dua format kolom:
  - **Kode Kemdiktisaintek**: urutan & header dari pemetaan versi aktif (`2027`, 101 kolom). Pilihan ganda F4 dan F16 dipecah per opsi bernilai 0/1 (F401…F415, F1601…F1613). Ada sheet "peringatan" untuk kolom wajib kosong.
  - **Teks pertanyaan**: kolom identitas berlabel + satu kolom per pertanyaan dengan judul kalimat pertanyaan dan nilai label jawaban; termasuk pertanyaan tambahan kampus.
- Header kolom identitas (`kode_pt`, `kode_prodi`, `nim`, `nama`, `tahun_lulus`, `email`, `no_hp`) belum dicocokkan dengan berkas "Unduh Template Excel" resmi. Ubah lewat menu Pemetaan ekspor bila berbeda. Provinsi/kabupaten (F5A1/F5A2) disimpan sebagai teks, belum memakai kode master wilayah.
- Menu super admin **Jurusan** (`/super/jurusan`): tambah, ubah (kode/jenjang/nama), aktif/nonaktif, dan hapus dengan konfirmasi. Jurusan yang masih dipakai alumni, lowongan, cakupan admin, atau periode tracer tidak bisa dihapus (API 409 menyebut pemakaiannya), hanya dinonaktifkan. Menambah kode jurusan yang pernah dihapus memulihkannya. Semua perubahan tercatat di log audit.

## Jenjang & master wilayah

- Jenjang jurusan hanya **D3** dan **D4** (migrasi `20261103160000_level_d3_d4`). Seed memakai 11 jurusan TEDC.
- Master wilayah Kemdiktisaintek (251 negara, 35 provinsi, 520 kota/kabupaten) dari `master_wilayah_negara_provinsi_kota_kabupaten.xlsx`, disimpan sebagai `apps/api/prisma/data/master-wilayah.json` (tabel `region_*`, migrasi `20261103161000_master_wilayah`). API: `GET /master/regions/countries|provinces?country=ID|regencies?province=010000`.
- Isian F5A0–F5A2 berupa pilihan berjenjang dan menyimpan **kode** (mis. `ID` / `010000` / `016300`); F5A1–F5A2 wajib dan hanya tampil bila negaranya Indonesia. Ekspor format kode berisi kode, format pertanyaan berisi nama wilayah.
- Provinsi karier dari kode diubah ke nama tanpa "Prov."; UMP dicocokkan dengan nama yang dinormalisasi ("Prov. D.K.I. Jakarta" = "DKI Jakarta"). Form UMP memilih provinsi dari master.
- Database yang sudah berjalan: `npm run db:wilayah` (isi tabel, ubah pertanyaan F5A0–F5A2, ubah jawaban teks lama ke kode; aman diulang).
- Uji e2e bisa dijalankan pada database terpisah: `tracer_e2e` + instance API `PORT=3100` + `E2E_ORIGIN=http://localhost:3100`.
