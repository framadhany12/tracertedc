# Skema Database

DDL lengkap (MySQL 8) ada di `assets/schema.sql`. File ini berisi ERD, peta tabel per modul, dan aturan yang tidak bisa diekspresikan dengan constraint SQL saja. Saat menulis `schema.prisma`, salin kolom dari `schema.sql`; jangan mengarang nama baru.

## Daftar isi
1. ERD
2. Peta tabel per modul
3. Aturan integritas di level aplikasi
4. Panduan Prisma
5. Seeder minimum

## 1. ERD

ERD dibagi tiga agar terbaca. Hanya kolom kunci yang ditampilkan.

### 1a. Pengguna, alumni & tracer

```mermaid
erDiagram
    users ||--o{ admin_scopes : "punya scope"
    users ||--o| alumni : "akun alumni"
    users ||--o{ refresh_tokens : "sesi login"
    users ||--o{ password_reset_tokens : ""
    users ||--o{ notifications : "in-app"
    users ||--o{ account_activations : ""
    users ||--o{ otp_codes : ""
    users ||--o{ consents : ""
    study_programs ||--o{ alumni : ""
    import_batches ||--o{ alumni : "asal impor"
    questionnaires ||--o{ questionnaire_sections : ""
    questionnaire_sections ||--o{ questions : ""
    questions ||--o{ question_options : ""
    questions ||--o{ question_conditions : "ditampilkan jika"
    questionnaires ||--o{ tracer_periods : "dipakai"
    tracer_periods ||--o{ tracer_responses : ""
    alumni ||--o{ tracer_responses : ""
    tracer_responses ||--o{ tracer_answers : ""
    questions ||--o{ tracer_answers : ""
    tracer_periods ||--o{ reminder_campaigns : ""
    reminder_campaigns ||--o{ outbound_messages : ""
    users ||--o{ outbound_messages : ""

    users {
        bigint id PK
        string username "NIM untuk alumni"
        enum role
        enum status
        bool must_change_password
    }
    alumni {
        bigint id PK
        bigint user_id FK
        bigint study_program_id FK
        string nim
        date graduation_date
        bool talent_visible
    }
    tracer_responses {
        bigint id PK
        bigint tracer_period_id FK
        bigint alumni_id FK
        enum status "belum_mengisi|sedang_mengisi|selesai"
        timestamp submitted_at
    }
```

### 1b. Karir & IKU

```mermaid
erDiagram
    alumni ||--o{ career_entries : "timeline"
    alumni ||--o| alumni_iku_snapshots : "cache IKU"
    alumni ||--o{ alumni_skills : ""
    skills ||--o{ alumni_skills : ""
    alumni ||--o{ alumni_certifications : ""
    alumni ||--o{ alumni_documents : ""
    salary_ranges ||--o{ career_entries : ""
    tracer_responses ||--o{ career_entries : "source=questionnaire"
    job_applications ||--o| career_entries : "source=hired"

    career_entries {
        bigint id PK
        bigint alumni_id FK
        enum activity_type "bekerja|wiraswasta|studi_lanjut|mencari_kerja"
        date start_date
        date end_date
        bool is_current "maks 1 per alumni"
        enum source "manual|questionnaire|hired"
    }
    alumni_iku_snapshots {
        bigint alumni_id PK
        enum current_activity
        smallint waiting_months
        bool counts_for_iku1
    }
```

### 1c. Perusahaan, loker, ATS & chat

```mermaid
erDiagram
    companies ||--o{ company_users : ""
    users ||--o| company_users : ""
    companies ||--o{ company_documents : ""
    companies ||--o{ company_verification_logs : ""
    companies ||--o{ job_postings : ""
    job_postings ||--o{ job_posting_study_programs : ""
    job_postings ||--o{ job_posting_skills : ""
    job_postings ||--o{ job_invitations : ""
    job_postings ||--o{ job_applications : ""
    alumni ||--o{ job_applications : ""
    alumni ||--o{ job_invitations : ""
    job_invitations ||--o| job_applications : "diterima"
    alumni_documents ||--o{ job_applications : "snapshot CV"
    job_applications ||--o{ application_status_histories : ""
    job_applications ||--o{ interview_schedules : ""
    job_applications ||--o| conversations : ""
    companies ||--o{ conversations : ""
    alumni ||--o{ conversations : ""
    conversations ||--o{ conversation_messages : ""
    conversation_messages ||--o{ message_reports : ""

    companies {
        bigint id PK
        string nib UK
        enum status "draft|pending|approved|rejected|suspended"
    }
    job_postings {
        bigint id PK
        bigint company_id FK
        enum status "draft|published|closed"
        date deadline
        smallint quota
    }
    job_applications {
        bigint id PK
        bigint job_posting_id FK
        bigint alumni_id FK
        enum status "applied|reviewed|interview|hired|rejected|withdrawn"
    }
```

## 2. Peta tabel per modul

| Modul | Tabel |
|---|---|
| Akses & akun | `users`, `admin_scopes`, `refresh_tokens`, `password_reset_tokens`, `account_activations`, `otp_codes`, `consents` |
| Master akademik | `study_programs` (= jurusan; tanpa fakultas) |
| Master alumni | `alumni`, `import_batches` |
| Profil | `skills`, `alumni_skills`, `alumni_certifications`, `alumni_documents` |
| Karir & IKU | `career_entries`, `alumni_iku_snapshots`, `salary_ranges`, `regional_minimum_wages` |
| Kuesioner | `questionnaires`, `questionnaire_sections`, `questions`, `question_options`, `question_conditions` |
| Periode tracer | `tracer_periods`, `tracer_period_study_programs`, `tracer_responses`, `tracer_answers` |
| Komunikasi keluar | `message_templates`, `reminder_campaigns`, `outbound_messages`, `notifications` |
| Perusahaan | `companies`, `company_users`, `company_documents`, `company_verification_logs` |
| Rekrutmen | `job_postings`, `job_posting_study_programs`, `job_posting_skills`, `job_invitations`, `job_applications`, `application_status_histories`, `interview_schedules` |
| Chat | `conversations`, `conversation_messages`, `message_reports` |
| Laporan | `kemdikti_export_mappings`, `export_jobs` |
| Sistem | `settings`, `audit_logs` |

## 3. Aturan integritas di level aplikasi

Constraint berikut tidak cukup dijaga oleh SQL; terapkan di service NestJS dan uji dengan Jest.

1. **Satu `is_current` per alumni** — dijaga unique index `current_marker` (diisi `alumni_id` oleh service saat entri menjadi current, `NULL` selain itu). Perpindahan current dilakukan dalam satu `prisma.$transaction()`: kunci baris alumni (`SELECT ... FOR UPDATE` via `$queryRaw`), nonaktifkan entri lama (`is_current=false`, `current_marker=null`), lalu insert entri baru.
2. **Kolom turunan yang dijaga service** (bukan generated column, karena Prisma Migrate tidak mendukungnya dengan baik): `alumni.graduation_year` = tahun `graduation_date`; `alumni.contact_missing` = email dan phone kosong. Hitung ulang di `AlumniService` setiap create/update/impor.
3. **`admin_scopes`**: `study_program_id` wajib bila `scope_level=prodi` (jurusan), NULL bila `universitas` (validasi DTO dengan class-validator `@ValidateIf`).
4. **Transisi status** `tracer_responses`, `companies`, `job_postings`, `job_applications`, `interview_schedules` hanya lewat satu modul state machine per entitas di `common/state-machines/` (mis. `applicationMachine.canTransition(from, to)`), tidak dengan `prisma.jobApplication.update({ data: { status } })` langsung di controller. Pelanggaran → `INVALID_STATUS_TRANSITION`.
5. **`tracer_responses` dibuat massal** saat periode diaktifkan (job `tracer:create-responses`) dan saat alumni baru diimpor ke angkatan target (dipanggil di akhir job impor).
6. **Soft delete**: Prisma extension menambahkan `deleted_at: null` ke query `find*` model yang punya `deleted_at`. `job_applications.cv_document_id` tetap bisa diunduh perusahaan walau dokumen di-soft-delete — gunakan client tanpa extension (`prisma.$unfiltered`) untuk kasus ini.
7. **Scope admin**: setiap query admin atas `alumni`, `tracer_responses`, `career_entries` memakai helper `adminScopeWhere(user)` yang menghasilkan filter `study_program_id IN (...)`.
8. **`alumni_iku_snapshots`** dihitung ulang oleh job `tracer:recalculate-iku` setiap kali `career_entries` berubah atau kuesioner disubmit; laporan IKU membaca tabel ini, bukan menghitung on-the-fly.

## 4. Panduan Prisma

- `assets/schema.prisma` sudah jadi (52 tabel, divalidasi dengan Prisma 6.1). Salin ke `apps/api/prisma/schema.prisma`, lalu `prisma migrate dev --name init`. Model PascalCase, field camelCase dipetakan ke nama SQL (`jobPostingId BigInt @map("job_posting_id")`, `@@map("job_applications")`); nama tabel & kolom di database tetap snake_case.
- Jika menambah kolom/tabel, ubah `schema.prisma` dan `schema.sql` bersamaan agar keduanya tetap sinkron. Perbedaan yang disengaja: di Prisma `created_at` wajib dengan default `now()` dan `updated_at` memakai `@updatedAt`.
- Foreign key ke `users` yang punya nama berbeda memakai nama field yang menjelaskan peran (`createdBy`, `verifiedBy`, `reopenedBy`); `MessageReport` memakai relasi bernama `MessageReportReporter` / `MessageReportReviewer`.
- Model alumni: `model Alumni { ... @@map("alumni") }` (bukan `Alumnus`).
- Enum MySQL → `enum` Prisma dengan `@map` bila nilai mengandung karakter khusus; nilai sama persis dengan `schema.sql` (`belum_mengisi`, `applied`, ...). Ekspor ulang enum yang sama di `packages/shared` untuk frontend.
- `BigInt` dari Prisma tidak bisa langsung di-`JSON.stringify`; pasang serializer global (`BigInt.prototype.toJSON = function () { return this.toString(); }`) atau gunakan `Int` bila volume data tidak membutuhkan BIGINT.
- Index FULLTEXT `job_postings` dideklarasikan dengan `@@fulltext([title, description])` (sudah GA di Prisma 6, tidak perlu preview feature).
- Kolom terenkripsi (`users.two_factor_secret`) dienkripsi/dekripsi oleh Prisma extension dengan AES-256-GCM memakai `FIELD_ENCRYPTION_KEY`.
- Tabel `notifications`, `refresh_tokens`, `password_reset_tokens` sudah ada di `schema.sql` (tidak ada tabel bawaan framework seperti di Laravel). Antrean BullMQ disimpan di Redis, bukan tabel.
- Uang & gaji disimpan sebagai `BigInt` rupiah tanpa desimal; IPK `Decimal(3,2)` (gunakan `Prisma.Decimal`, jangan `number` untuk perbandingan).

## 5. Seeder minimum (`prisma/seed.ts`)

| Bagian seed | Isi |
|---|---|
| `seedSuperAdmin` | 1 super admin dari `.env` (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`) |
| `seedReferences` | jurusan contoh, `salary_ranges`, `skills` umum |
| `seedSettings` | `iku.waiting_months_max=6`, `iku.ump_multiplier=1.2`, `auth.activation_days=7`, `reminder.min_interval_hours=24` |
| `seedMessageTemplates` | template aktivasi, reminder, OTP, notifikasi ATS (email & WA) |
| `seedKemdiktiQuestionnaire` | kuesioner standar Kemdikti dengan `questions.code` resmi |
| `seedDemo` (hanya bila `NODE_ENV=development`) | alumni, perusahaan approved, loker, lamaran di berbagai status |
