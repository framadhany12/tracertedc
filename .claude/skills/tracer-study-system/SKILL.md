---
name: tracer-study-system
description: Spesifikasi lengkap, alur aplikasi, flowmap, dan skema database untuk Sistem Tracer Study + Portal Rekrutmen (ATS) perguruan tinggi yang terintegrasi standar Kemdiktisaintek / IKU 1, dibangun dengan React (frontend) dan backend sepenuhnya Node.js (NestJS, Prisma + MySQL, BullMQ, Socket.IO). Gunakan skill ini setiap kali user membangun, menulis kode, mendesain, mereview, atau melengkapi bagian mana pun dari aplikasi tracer study, kuesioner alumni, job portal/lowongan kerja alumni, ATS pelamar, verifikasi perusahaan mitra, riwayat karir alumni, broadcast reminder, impor data alumni (Excel/CSV), atau ekspor data tracerstudy.kemdiktisaintek.go.id — termasuk saat user hanya menyebut "migration", "endpoint", "halaman", "tabel", "alur", "flow", atau "rancangan" di project tracer ini tanpa menyebut nama skill.
---

# Sistem Tracer Study & Portal Rekrutmen

Skill ini adalah sumber kebenaran tunggal (single source of truth) untuk aplikasi Tracer Study + Portal Rekrutmen. Dokumen rancangan awal user (`rancangan_sistem_tracer_study_dan_portal_rekrutmen.md`) hanya menjelaskan fitur di level tinggi; skill ini melengkapinya dengan state machine, aturan bisnis, edge case, skema database, dan pembagian tanggung jawab antar-stack sehingga setiap alur punya awal, akhir, dan jalur gagal yang jelas.

Tujuannya: setiap kali Claude menulis kode atau mereview rancangan untuk project ini, hasilnya konsisten satu sama lain (nama tabel, nama status, siapa boleh melakukan apa) dan tidak ada alur yang "menggantung".

## Kapan membaca file referensi mana

Jangan muat semuanya sekaligus. Pilih sesuai tugas:

| Tugas | Baca |
|---|---|
| Mengerjakan/memahami satu alur (impor, login pertama, kuesioner, lamaran, dll.) | `references/alur-lengkap.md` (bagian alur terkait) |
| Butuh diagram alur / state machine / flowmap | `references/flowmap.md` |
| Membuat migration, model, relasi, query, seeder | `assets/schema.prisma` (salin ke `apps/api/prisma/`) + `references/database-schema.md`; `assets/schema.sql` untuk melihat DDL mentah |
| Menentukan letak file (modul NestJS / fitur React), endpoint API, guard, queue, event realtime | `references/arsitektur-stack.md` |
| Perhitungan IKU 1, masa tunggu, ekspor Kemdiktisaintek | `references/iku1-ekspor.md` |
| Mereview / menyempurnakan dokumen rancangan atau PR | `references/checklist-review.md` |

## Arsitektur singkat

Backend sepenuhnya Node.js (keputusan user); tidak ada PHP/Laravel di project ini.

- **Backend: Node.js 20 + NestJS + TypeScript** — REST API `/api/v1`, semua aturan bisnis, auth JWT + refresh token, RBAC lewat guard, Prisma ORM ke MySQL 8. Socket.IO gateway (chat, notifikasi, dasbor live) berjalan di proses yang sama.
- **Worker: NestJS entrypoint kedua** — BullMQ + Redis untuk email, WhatsApp, impor/ekspor Excel, reminder, dan job terjadwal. Satu codebase dengan API, jadi aturan bisnis tidak ditulis dua kali.
- **Frontend: React (Vite + TypeScript)** — UI keempat peran. Hanya validasi form; gating (mis. job portal terkunci) selalu ditegakkan ulang di API.
- **`packages/shared`** — enum status & kode error dipakai bersama backend dan frontend agar nilai tidak bergeser.

Jika user ingin mengganti NestJS/Prisma (mis. Express + TypeORM), ikuti user dan perbarui `references/arsitektur-stack.md` serta `references/database-schema.md`.

## Peran (RBAC)

| Peran | Kode `users.role` | Ruang lingkup |
|---|---|---|
| Super Admin | `super_admin` | Seluruh sistem |
| Admin Tracer | `admin_tracer` | Dibatasi `admin_scopes`: universitas / jurusan (`prodi`); TEDC tidak memakai fakultas |
| Alumni | `alumni` | Data dirinya sendiri |
| Perusahaan | `employer` | Data perusahaannya (`company_users`) |

Admin Tracer tingkat prodi hanya melihat alumni prodinya; ini wajib diterapkan di query (global scope / policy), bukan hanya disembunyikan di UI.

## Aturan bisnis inti (invarian)

Aturan ini paling sering dilanggar saat coding. Alasannya disertakan agar bisa diterapkan pada kasus yang belum tercantum.

1. **Tidak ada sign-up publik untuk alumni.** Akun alumni hanya lahir dari master data (impor Excel/CSV). Alasan: validitas data tracer bergantung pada identitas lulusan yang sudah terverifikasi kampus.
2. **Job portal terkunci sampai kuesioner wajib berstatus `selesai`.** Kunci dicek di guard NestJS (`TracerCompletedGuard`) dan juga di UI. Yang dicek adalah respons untuk *periode tracer wajib yang berlaku bagi angkatan alumni itu*; jika tidak ada periode yang berlaku, portal terbuka. Alasan: kuesioner adalah kewajiban pelaporan; portal adalah insentifnya.
3. **Status pengisian hanya tiga:** `belum_mengisi` → `sedang_mengisi` (saat autosave pertama) → `selesai` (saat submit valid). Tidak pernah mundur. Koreksi setelah selesai dilakukan admin dengan membuka ulang respons (tercatat di audit log), bukan dengan mengubah status diam-diam.
4. **Riwayat karir tidak pernah ditimpa.** Menambah pekerjaan baru = insert baris baru. Entri lama otomatis `is_current = false` dan `end_date` diisi jika kosong. Hanya satu entri `is_current = true` per alumni.
5. **Data IKU 1 diambil dari entri karir `is_current`** (ditambah entri pertama untuk masa tunggu). Kuesioner yang selesai juga menulis/memperbarui entri karir sehingga kedua sumber tidak pernah berbeda.
6. **Perusahaan hanya bisa memasang loker dan mencari talenta setelah `companies.status = approved`.** Penolakan wajib menyertakan alasan dan perusahaan boleh mengajukan ulang.
7. **Status lamaran mengikuti state machine** `applied → reviewed → interview → hired`, dengan `rejected` dari status non-final mana pun dan `withdrawn` oleh alumni sebelum final. Setiap perubahan dicatat di `application_status_histories` dan memicu notifikasi.
8. **Chat hanya terbuka jika ada konteks rekrutmen:** lamaran berstatus `interview`, atau undangan dari talent search ke alumni yang `talent_visible = true`. Alumni tidak bisa memulai chat ke perusahaan sembarang. Alasan: mencegah spam dan melindungi data pribadi alumni.
9. **Kontak alumni (email/HP) tidak terlihat di talent search.** Hanya muncul ke perusahaan setelah alumni melamar atau menerima undangan. Ini sejalan dengan UU PDP No. 27/2022.
10. **`hired` memicu prompt ke alumni** untuk menambah entri karir baru yang sudah terisi (perusahaan, posisi). Alumni tetap mengonfirmasi; sistem tidak menulis karir tanpa persetujuan. Ini menutup loop: rekrutmen di portal ikut memperbarui data IKU 1.
11. **Semua pengiriman (email/WA) lewat queue dan tercatat di `outbound_messages`** dengan status `queued/sent/delivered/failed`. Reminder dibatasi maksimal 1 kali per alumni per 24 jam per channel.
12. **Ambang IKU 1 (UMP, batas masa tunggu, rentang gaji) disimpan di tabel `settings` / `regional_minimum_wages`**, tidak di-hardcode, karena regulasi Kemdiktisaintek dan UMP berubah tiap tahun.

## Cara kerja saat membangun fitur

1. Identifikasi alur yang disentuh dan baca bagiannya di `references/alur-lengkap.md`.
2. Pakai nama tabel, kolom, dan enum persis seperti di `references/database-schema.md`. Jika butuh kolom baru, tambahkan juga ke skema di skill (atau sebutkan ke user) agar rujukan tetap sinkron.
3. Tempatkan kode di layer yang benar sesuai `references/arsitektur-stack.md`.
4. Implementasikan jalur gagal yang tercantum (token kedaluwarsa, impor baris invalid, perusahaan ditolak, loker lewat deadline, dsb.), bukan hanya jalur sukses.
5. Tulis test untuk setiap transisi state yang disentuh (Jest + Supertest di backend, Vitest di React).

## Cara kerja saat mereview / menyempurnakan rancangan

1. Baca dokumen rancangan user.
2. Jalankan `references/checklist-review.md` terhadap dokumen tersebut.
3. Laporkan celah dalam format:

```
## Ringkasan
<1–3 kalimat kondisi rancangan>

## Celah ditemukan
| # | Alur/Bagian | Masalah | Dampak | Usulan perbaikan |

## Usulan tambahan alur / tabel
<diagram mermaid atau potongan skema bila perlu>
```

4. Jika user meminta dokumen diperbarui, tulis ulang bagian terkait dengan tetap mempertahankan struktur bab aslinya (1. Arsitektur, 2. RBAC, 3. Alur, 4. IKU 1) dan tambahkan bab baru di belakang, bukan merombak urutan.

## Konvensi penamaan

- Tabel & kolom: `snake_case`, bahasa Inggris (`job_applications`, `graduation_date`).
- Nilai enum status yang tampil ke user Indonesia memakai label terjemahan di frontend; nilai di DB tetap konsisten seperti di skema (mis. `belum_mengisi`, `applied`).
- Endpoint: `/api/v1/{resource}` dengan prefix peran untuk area admin: `/api/v1/admin/...`, `/api/v1/employer/...`, `/api/v1/alumni/...`.
