# Alur Lengkap Aplikasi

Setiap alur ditulis dengan format: **Aktor → Prasyarat → Langkah → Aturan → Jalur gagal → Data tersentuh**. Diagram visual tiap alur ada di `flowmap.md` dengan kode yang sama (A1, A2, ...).

## Daftar isi

- A. Persiapan sistem (Super Admin)
  - A1. Setup awal & master referensi
  - A2. Manajemen Admin Tracer & scope
  - A3. Template ekspor Kemdiktisaintek
- B. Data alumni & akun
  - B1. Impor master data alumni (Excel/CSV)
  - B2. (Dihapus) Sinkronisasi dari PDDikti
  - B3. Generate akun & distribusi kredensial
  - B4. Aktivasi & login pertama alumni
  - B5. Lupa password / kirim ulang aktivasi
- C. Tracer study
  - C1. Membuat kuesioner & periode tracer
  - C2. Pengisian kuesioner oleh alumni
  - C3. Monitoring & broadcast reminder
  - C4. Buka ulang respons (koreksi)
- D. Perusahaan
  - D1. Registrasi perusahaan
  - D2. Verifikasi perusahaan oleh Admin Tracer
- E. Rekrutmen
  - E1. Siklus hidup lowongan
  - E2. Melamar pekerjaan
  - E3. ATS: pengelolaan pelamar
  - E4. Talent search & undangan
  - E5. Chat / direct message
- F. Profil & karir alumni
  - F1. Profil profesional & portofolio
  - F2. Riwayat karir (timeline multi-pekerjaan)
- G. Pelaporan
  - G1. Dasbor & statistik
  - G2. Ekspor Kemdiktisaintek
- H. Lintas fitur: notifikasi, audit log, keamanan

---

## A. Persiapan sistem

### A1. Setup awal & master referensi
- **Aktor:** Super Admin
- **Prasyarat:** Aplikasi ter-deploy, seeder Super Admin pertama dijalankan (`pnpm --filter api prisma db seed`, membaca kredensial dari `.env`).
- **Langkah:**
  1. Login Super Admin, wajib aktifkan 2FA (TOTP) pada login pertama.
  2. Isi master: `study_programs` = jurusan (kode prodi PDDikti, jenjang; TEDC tidak memakai fakultas), `salary_ranges`, `regional_minimum_wages`, `skills` awal.
  3. Isi `settings`: nama institusi, kode PT PDDikti, batas masa tunggu IKU (default 6 bulan), pengali UMP (default 1.2), masa berlaku token aktivasi (default 7 hari), batas reminder (1/24 jam).
  4. Isi `message_templates` untuk kredensial, reminder, notifikasi ATS (email & WA).
- **Aturan:** Prodi tidak boleh dihapus jika sudah dipakai alumni/loker (soft delete + `is_active=false`).
- **Data:** `study_programs`, `settings`, `salary_ranges`, `regional_minimum_wages`, `message_templates`.

### A2. Manajemen Admin Tracer & scope
- **Aktor:** Super Admin
- **Langkah:**
  1. Buat user `role=admin_tracer`, isi nama & email.
  2. Pilih scope: `universitas` / `prodi` (= jurusan, pilih jurusan). Satu admin boleh punya beberapa baris scope.
  3. Sistem kirim email aktivasi (alur B4 versi admin: set password + 2FA opsional).
  4. Super Admin dapat menonaktifkan admin (`users.status=suspended`); sesi aktifnya dicabut (semua `refresh_tokens` milik user diisi `revoked_at`).
- **Aturan:** Semua query admin difilter scope. Verifikasi perusahaan (D2) hanya oleh admin scope `universitas`, karena perusahaan tidak terikat prodi.
- **Data:** `users`, `admin_scopes`, `audit_logs`.

### A3. Template ekspor Kemdiktisaintek
- **Aktor:** Super Admin
- **Langkah:** kelola `kemdikti_export_mappings` per versi template (urutan kolom, header, sumber nilai).

---

## B. Data alumni & akun

### B1. Impor master data alumni
- **Aktor:** Admin Tracer
- **Prasyarat:** Prodi tujuan berada dalam scope admin.
- **Langkah:**
  1. Unduh template Excel (kolom: `nim, nama, email, no_hp, kode_prodi, tahun_masuk, tanggal_lulus, ipk, jenis_kelamin`).
  2. Unggah file → sistem buat `import_batches` (`status=validating`) dan memproses di queue.
  3. Validasi per baris: NIM wajib & unik per prodi; format email; no HP dinormalisasi ke `62xxxxxxxxxx`; `kode_prodi` ada dan dalam scope; `tanggal_lulus` valid dan tidak di masa depan; IPK 0–4.
  4. Tampilkan **pratinjau**: jumlah baris baru, baris yang akan memperbarui data lama (NIM sudah ada), baris error (dengan alasan).
  5. Admin klik **Konfirmasi Impor** → baris valid disimpan (`upsert` berdasarkan NIM), `status=completed`. Baris error dapat diunduh sebagai Excel laporan error.
- **Aturan:**
  - Impor ulang NIM yang sama memperbarui kontak & data akademik, **tidak** membuat akun ganda dan tidak mengubah password.
  - Alumni tanpa email *dan* tanpa no HP tetap disimpan tetapi ditandai `contact_missing` sehingga muncul di filter dasbor.
- **Jalur gagal:** file bukan xlsx/csv atau header tidak cocok → batch `failed` sebelum pratinjau; admin batal di pratinjau → batch `cancelled`, tidak ada data tersimpan.
- **Data:** `import_batches`, `alumni`, `audit_logs`.

### B2. (Dihapus) Sinkronisasi dari PDDikti
Fitur tarik data PDDikti tidak dipakai di Tracer Study Politeknik TEDC. Data alumni hanya masuk lewat impor Excel/CSV (B1). Kode prodi PDDikti tetap disimpan di `study_programs.pddikti_code` untuk ekspor Kemdiktisaintek.

### B3. Generate akun & distribusi kredensial
- **Aktor:** Admin Tracer (pilih batch/filter), Sistem
- **Langkah:**
  1. Admin pilih alumni (per batch impor, prodi, atau tahun lulus) yang belum punya akun.
  2. Sistem membuat `users` (`role=alumni`, `username=NIM`, `status=pending_activation`, `must_change_password=true`) dan menautkan `alumni.user_id`.
  3. Sistem membuat token aktivasi (simpan hash di `account_activations`, berlaku N hari).
  4. Kirim tautan aktivasi via email dan/atau WA (pilihan admin). Tautan aktivasi lebih disarankan dibanding password sementara karena tidak pernah menyimpan password plain di log/pesan.
  5. Setiap pengiriman tercatat di `outbound_messages`.
- **Aturan:** Generate bersifat idempoten — alumni yang sudah punya akun dilewati. Kirim ulang membatalkan token lama (`revoked_at`).
- **Jalur gagal:** email bounce / WA gagal → `outbound_messages.status=failed`, alumni masuk daftar "Gagal Terkirim" di dasbor untuk dikirim ulang via channel lain.

### B4. Aktivasi & login pertama alumni
- **Aktor:** Alumni
- **Langkah:**
  1. Buka tautan aktivasi → sistem cek token (ada, belum dipakai, belum kedaluwarsa, tidak dicabut).
  2. Alumni membuat password baru (min. 8 karakter, kombinasi huruf & angka).
  3. Alumni memverifikasi/memperbarui email & no HP; OTP 6 digit dikirim ke kontak yang diubah (berlaku 5 menit, maks 5 percobaan).
  4. Alumni menyetujui pernyataan pemrosesan data pribadi (`consents`, menyimpan versi teks & waktu).
  5. `users.status=active`, token ditandai `used_at`. Alumni diarahkan ke halaman kuesioner jika ada periode wajib yang belum selesai; jika tidak, ke dasbor.
- **Alternatif:** jika admin memakai password sementara, login pertama memaksa ganti password (`must_change_password=true`) lalu lanjut langkah 3.
- **Jalur gagal:** token kedaluwarsa → halaman "Tautan kedaluwarsa" dengan tombol "Minta tautan baru" (alur B5). Login 5x gagal → kunci 15 menit.

### B5. Lupa password / kirim ulang aktivasi
- Alumni memasukkan NIM atau email → jika akun `pending_activation`, kirim ulang tautan aktivasi; jika `active`, kirim tautan reset password. Respons di layar selalu sama ("Jika data cocok, tautan telah dikirim") agar tidak membocorkan NIM yang terdaftar. Rate limit 3 permintaan/jam.

---

## C. Tracer study

### C1. Membuat kuesioner & periode tracer
- **Aktor:** Admin Tracer (scope universitas) / Super Admin
- **Langkah:**
  1. Buat `questionnaires` (tipe `kemdikti` atau `internal`), susun `questionnaire_sections` & `questions`. Pertanyaan standar Kemdiktisaintek memakai `questions.code` sesuai kode variabel resmi (mis. `f8`, `f502`) agar ekspor dapat dipetakan.
  2. Atur logika tampil (`question_conditions`): mis. pertanyaan nama perusahaan hanya tampil jika status = bekerja.
  3. Pratinjau kuesioner sebagai alumni.
  4. Buat `tracer_periods`: nama, rentang tahun lulus target, kuesioner, tanggal mulai–selesai, `is_mandatory`.
  5. Aktifkan periode → sistem membuat `tracer_responses` berstatus `belum_mengisi` untuk setiap alumni target.
- **Aturan:**
  - Kuesioner yang sudah dipakai periode aktif **dikunci** (`is_locked=true`); perubahan membuat versi baru (salin) agar jawaban lama tetap bermakna.
  - Alumni yang diimpor setelah periode aktif dan termasuk target otomatis dibuatkan `tracer_responses`.
- **Jalur gagal:** periode tanpa kuesioner atau tanggal selesai < mulai → validasi menolak aktivasi.

### C2. Pengisian kuesioner oleh alumni
- **Aktor:** Alumni
- **Langkah:**
  1. Alumni membuka kuesioner periode aktif. Jika profil karir sudah ada, jawaban terkait (status kerja, perusahaan, gaji) **diprefill** dari entri `is_current`.
  2. Jawaban disimpan otomatis per bagian (autosave/debounce). Autosave pertama mengubah status ke `sedang_mengisi` dan mengisi `started_at`.
  3. Alumni dapat keluar dan melanjutkan kapan saja selama periode aktif.
  4. Submit → validasi server (semua pertanyaan wajib yang *tampil* sudah dijawab, sesuai logika kondisi).
  5. Valid → `status=selesai`, `submitted_at` diisi, jawaban dikunci, lalu sistem:
     - membuat/memperbarui entri karir dari jawaban (alur F2, `source=questionnaire`),
     - menghitung ulang cache IKU alumni,
     - membuka job portal (respon API `tracer_completed=true`), menampilkan notifikasi "Job portal sudah terbuka".
- **Aturan:** Pertanyaan yang tersembunyi oleh logika kondisi tidak disimpan/dihapus jawabannya saat submit (mencegah data basi).
- **Jalur gagal:** periode berakhir saat alumni masih `sedang_mengisi` → respons tetap `sedang_mengisi`, tidak bisa disubmit; job portal tetap terkunci kecuali admin memperpanjang periode atau membuka periode baru. Validasi gagal → tampilkan daftar pertanyaan yang belum dijawab dan arahkan ke bagiannya.

### C3. Monitoring & broadcast reminder
- **Aktor:** Admin Tracer
- **Langkah:**
  1. Dasbor menampilkan per periode & per prodi (sesuai scope): jumlah `selesai`, `sedang_mengisi`, `belum_mengisi`, persentase response rate, dan daftar "kontak tidak ada" / "pengiriman gagal".
  2. Admin klik **Kirim Pengingat** → pilih target (`belum_mengisi`, opsional `sedang_mengisi`), channel (email/WA/keduanya), template.
  3. Sistem membuat `reminder_campaigns`, menyaring alumni yang sudah diingatkan < 24 jam di channel yang sama, lalu mengantrekan pesan.
  4. Hasil kampanye (terkirim/gagal/dilewati) tampil di riwayat kampanye.
- **Opsional:** reminder otomatis terjadwal (mis. H+7, H+14, H-3 sebelum periode ditutup) yang dikonfigurasi di periode.
- **Aturan:** Dasbor real-time = diperbarui via event (Node.js) atau polling 30 detik; angka dihitung dari `tracer_responses`, bukan dihitung di frontend.

### C4. Buka ulang respons (koreksi)
- Admin dapat membuka ulang respons `selesai` (mis. alumni salah isi) → status kembali `sedang_mengisi` dengan `reopened_at`, `reopened_by`, alasan wajib, tercatat di `audit_logs`. Job portal **tetap terbuka** selama pembukaan ulang (alumni sudah pernah memenuhi kewajiban). Ini satu-satunya pengecualian aturan "status tidak mundur".

---

## D. Perusahaan

### D1. Registrasi perusahaan
- **Aktor:** Calon employer (publik)
- **Langkah:**
  1. Isi akun: nama PIC, email kantor, no HP, password → verifikasi email.
  2. Isi profil perusahaan: nama, bidang industri, alamat, kota/provinsi, website, NIB, NPWP, logo.
  3. Unggah dokumen legalitas (`company_documents`: NIB/akta, NPWP; PDF/JPG maks 5 MB).
  4. Submit → `companies.status=pending`; Admin Tracer universitas mendapat notifikasi.
  5. Selama `pending`, employer hanya bisa melihat/mengedit profil; menu loker & talent search terkunci dengan pesan status.
- **Aturan:** Satu NIB = satu perusahaan; jika NIB sudah terdaftar, arahkan untuk meminta undangan dari pemilik akun perusahaan (`company_users`).
- **Jalur gagal:** email tidak diverifikasi dalam 7 hari → akun dihapus oleh scheduler.

### D2. Verifikasi perusahaan
- **Aktor:** Admin Tracer (scope universitas)
- **Langkah:** tinjau profil & dokumen → **Approve** (`approved`, `verified_by`, `verified_at`) atau **Reject** (alasan wajib) → notifikasi email ke employer.
- **Setelah reject:** employer memperbaiki data lalu **Ajukan Ulang** → kembali `pending` (riwayat di `company_verification_logs`).
- **Suspend:** admin dapat men-suspend perusahaan yang melanggar → semua loker `published` otomatis `closed`, lamaran aktif diberi notifikasi ke alumni.

---

## E. Rekrutmen

### E1. Siklus hidup lowongan
- **Aktor:** Employer (perusahaan `approved`)
- **State:** `draft → published → closed`, plus `closed` otomatis saat `deadline` lewat atau kuota terpenuhi (jumlah `hired` = `quota`).
- **Langkah:** isi judul, deskripsi, tipe kerja, lokasi, rentang gaji (+ opsi sembunyikan), minimal IPK, prodi yang ditargetkan (boleh "semua prodi"), skill, kuota, deadline → simpan draft atau publikasikan.
- **Aturan:**
  - Loker yang sudah punya pelamar tidak boleh mengubah kualifikasi inti (prodi, IPK); boleh mengubah deskripsi & memperpanjang deadline.
  - Employer dapat membuka kembali loker `closed` selama deadline belum lewat atau diperpanjang.
- **Scheduler:** job harian menutup loker lewat deadline dan memberi tahu employer.

### E2. Melamar pekerjaan
- **Aktor:** Alumni
- **Prasyarat:** akun `active`, tracer wajib `selesai`, profil minimum lengkap (CV terunggah atau resume digital terisi).
- **Langkah:**
  1. Cari loker (filter: prodi, lokasi, tipe kerja, gaji, skill). Sistem menandai loker "Sesuai profil" jika prodi & IPK memenuhi.
  2. Klik **Lamar** → pilih CV, tulis surat lamaran opsional → konfirmasi.
  3. `job_applications` dibuat `status=applied`; snapshot CV disimpan (dokumen yang dipakai saat melamar tidak berubah walau alumni memperbarui CV).
  4. Notifikasi ke employer.
- **Aturan:** satu lamaran per alumni per loker (unique). Alumni yang IPK/prodinya tidak memenuhi tetap **boleh** melamar tetapi diberi peringatan — keputusan di tangan perusahaan. (Ubah menjadi blokir keras jika kampus menghendaki.)
- **Withdraw:** alumni dapat menarik lamaran selama status belum `hired`/`rejected` → `withdrawn`.
- **Jalur gagal:** loker sudah `closed` saat submit → tolak dengan pesan; tracer belum selesai → API 403 `TRACER_NOT_COMPLETED` dan UI mengarahkan ke kuesioner.

### E3. ATS: pengelolaan pelamar
- **Aktor:** Employer
- **State machine:**
  ```
  applied → reviewed → interview → hired
     │          │           │
     └──────────┴───────────┴──→ rejected
  (alumni) applied/reviewed/interview → withdrawn
  ```
- **Langkah:**
  1. Employer melihat daftar pelamar per loker (kolom kanban per status atau tabel).
  2. Membuka detail pelamar → status otomatis `applied → reviewed` saat pertama kali dibuka (bisa juga manual).
  3. Pindah ke `interview` → wajib isi undangan wawancara (`interview_schedules`: waktu, mode online/offline, lokasi/tautan, catatan). Sistem membuka percakapan chat (E5) dan mengirim notifikasi in-app + email + WA ke alumni.
  4. Alumni mengonfirmasi atau meminta jadwal ulang dari halaman lamaran.
  5. `hired` atau `rejected` (alasan opsional untuk alumni, catatan internal untuk perusahaan).
  6. `hired` → notifikasi ke alumni + prompt "Tambahkan ke riwayat karir" (alur F2, `source=hired`).
- **Aturan:** status final (`hired`, `rejected`, `withdrawn`) tidak bisa diubah lagi. Transisi lompat (mis. `applied → interview`) diperbolehkan karena sama dengan review terlewati; transisi mundur tidak.
- **Data:** `job_applications`, `application_status_histories`, `interview_schedules`, `notifications`, `conversations`.

### E4. Talent search & undangan
- **Aktor:** Employer (approved)
- **Langkah:** cari alumni dengan filter prodi, tahun lulus, IPK minimum, skill, sertifikasi, lokasi, status `open_to_work`. Hasil hanya menampilkan alumni `talent_visible = true` dan tracer `selesai`; data yang terlihat: nama, prodi, tahun lulus, skill, ringkasan pengalaman (tanpa kontak).
- **Undang:** employer mengirim **undangan melamar** untuk loker tertentu (`job_invitations`) → alumni mendapat notifikasi; jika menerima, otomatis dibuat lamaran `applied` dan chat terbuka.
- **Aturan:** batas undangan per perusahaan per hari (mis. 50) untuk mencegah spam.

### E5. Chat / direct message
- **Aktor:** Employer & Alumni
- **Pembuka percakapan:** lamaran masuk `interview`, atau undangan talent search diterima.
- **Langkah:** klien mengirim event Socket.IO `message:send` (atau `POST /conversations/:id/messages` bila socket putus) → `ChatService` memeriksa hak akses & status read-only → simpan → emit `message:new` ke room `user:{penerima}` → notifikasi in-app; job BullMQ tertunda 10 menit mengirim ringkasan email bila pesan belum dibaca.
- **Aturan:** percakapan menjadi read-only 30 hari setelah lamaran final. Lampiran dibatasi PDF/gambar 5 MB. Laporan pesan tidak pantas (`message_reports`) dapat ditinjau Admin Tracer.

---

## F. Profil & karir alumni

### F1. Profil profesional & portofolio
- Resume digital (ringkasan, pendidikan otomatis dari data kampus, skill dari master `skills`, sertifikasi dengan masa berlaku, dokumen pendukung).
- Pengaturan privasi: `open_to_work`, `talent_visible`.
- Indikator kelengkapan profil (%) — minimal untuk melamar: CV atau ringkasan + 1 skill.

### F2. Riwayat karir (timeline multi-pekerjaan)
- **Aktor:** Alumni (manual), Sistem (dari kuesioner / hired)
- **Jenis aktivitas:** `bekerja`, `wiraswasta`, `studi_lanjut`, `mencari_kerja` — agar timeline juga merepresentasikan status IKU 1 non-kerja.
- **Langkah tambah entri:**
  1. Menu **Profil > Riwayat Karir** → **Tambah**.
  2. Isi jenis aktivitas & detail (nama tempat kerja/usaha/kampus, jabatan, tipe kerja, rentang gaji, tanggal mulai, kesesuaian bidang ilmu, provinsi).
  3. Sistem, dalam satu transaksi DB:
     - jika `start_date` baru ≥ `start_date` entri current: entri lama → `is_current=false`, `end_date = start_date baru − 1 hari` (jika `end_date` kosong); entri baru → `is_current=true`;
     - jika `start_date` baru < entri current (input riwayat lama yang terlupa): simpan sebagai riwayat (`is_current=false`), `end_date` wajib diisi;
     - hitung ulang cache IKU alumni (masa tunggu dari entri bekerja/wiraswasta paling awal).
- **Aturan:**
  - Entri tidak pernah dihapus permanen oleh alumni; "hapus" = soft delete dan tetap terlihat di audit. Mengedit entri `source=questionnaire` diperbolehkan tetapi jawaban kuesioner asli tidak berubah.
  - Jika alumni mengisi `end_date` pada entri current tanpa entri baru (berhenti kerja), sistem menyarankan menambah entri `mencari_kerja`.
- **Pengingat berkala:** setiap 6 bulan sistem meminta alumni mengonfirmasi bahwa pekerjaan saat ini masih sama (menjaga data IKU tetap segar).

---

## G. Pelaporan

### G1. Dasbor & statistik
- **Super Admin:** makro universitas (response rate per jurusan, capaian IKU 1, jumlah perusahaan, loker, pelamar, hired), kesehatan sistem (queue gagal, sinkron gagal).
- **Admin Tracer:** sesuai scope — status pengisian, sebaran status kerja, masa tunggu rata-rata, kesesuaian bidang, sebaran gaji, top perusahaan perekrut.
- **Employer:** jumlah pelamar per loker, funnel ATS.
- Semua angka berasal dari endpoint agregasi di backend Node.js (dengan cache Redis 5–15 menit), bukan dihitung di React.

### G2. Ekspor Kemdiktisaintek
- Lihat `iku1-ekspor.md`. Ringkas: admin pilih periode & prodi → job queue membuat file sesuai `kemdikti_export_mappings` versi aktif → file tersedia untuk diunduh 7 hari → tercatat di `export_jobs` & `audit_logs`.

---

## H. Lintas fitur

### Notifikasi
| Peristiwa | Penerima | Channel |
|---|---|---|
| Akun dibuat / aktivasi | Alumni | Email, WA |
| Periode tracer dibuka, reminder | Alumni | Email, WA |
| Kuesioner selesai → portal terbuka | Alumni | In-app |
| Perusahaan mendaftar | Admin Tracer universitas | In-app, email |
| Perusahaan approve/reject | Employer | Email, in-app |
| Lamaran baru | Employer | In-app, email (digest harian opsional) |
| Status lamaran berubah | Alumni | In-app, email; `interview` & `hired` juga WA |
| Pesan chat baru | Lawan bicara | In-app realtime; email bila offline |
| Loker ditutup otomatis | Employer | In-app |
| Sinkron/ekspor gagal | Super Admin / peminta | In-app |

### Audit log
Catat: login/logout admin, impor, generate akun, kirim reminder, approve/reject/suspend perusahaan, buka ulang respons, ekspor data, perubahan settings & scope. Simpan `old_values`/`new_values` JSON, IP, user agent.

### Keamanan & privasi
- JWT access token 15 menit + refresh token httpOnly cookie yang dirotasi; rate limiting login & OTP (`@nestjs/throttler` + Redis).
- Enkripsi kolom sensitif (kredensial integrasi, secret 2FA) dengan AES-256-GCM lewat Prisma extension.
- File privat (CV, dokumen legalitas) di disk privat; unduh via signed URL berumur pendek dengan cek policy.
- Hak alumni (UU PDP): unduh data pribadi, minta penghapusan akun (anonimisasi — data agregat tracer tetap dipertahankan tanpa identitas).
