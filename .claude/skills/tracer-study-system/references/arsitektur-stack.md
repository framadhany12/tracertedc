# Arsitektur Stack: React + Node.js (full JavaScript/TypeScript)

## Daftar isi
1. Pilihan teknologi
2. Diagram komponen
3. Struktur folder
4. Autentikasi & otorisasi
5. Daftar endpoint API
6. Event realtime (Socket.IO)
7. Queue & scheduler (BullMQ)
8. Lingkungan pengembangan

## 1. Pilihan teknologi

Seluruh backend memakai Node.js. Frontend React. Satu bahasa (TypeScript) di kedua sisi sehingga tipe DTO/enum bisa dibagi lewat paket `shared`.

| Layer | Teknologi | Fungsi |
|---|---|---|
| Frontend | React 18 + TypeScript, Vite, React Router, TanStack Query, React Hook Form + Zod, Tailwind, socket.io-client | UI keempat peran, validasi form, render state dari API |
| Backend API | Node.js 20 LTS, **NestJS 10**, TypeScript | REST API `/api/v1`, aturan bisnis, RBAC (guard), validasi DTO |
| ORM & DB | **Prisma** + MySQL 8 | Model, migration, transaksi |
| Realtime | Socket.IO (Nest `@WebSocketGateway`) + `@socket.io/redis-adapter` | Chat, notifikasi in-app, progres impor/ekspor, dasbor live |
| Queue & scheduler | **BullMQ** + Redis 7 (`@nestjs/bullmq`) | Email, WhatsApp, impor, ekspor, reminder, job terjadwal |
| Email | Nodemailer (SMTP) | Aktivasi, reminder, notifikasi |
| WhatsApp | Provider HTTP (WhatsApp Cloud API / Fonnte / Wablas) dipanggil dari worker | Kredensial, reminder, notifikasi |
| Excel/CSV | ExcelJS (stream) + `csv-parse` | Impor alumni, ekspor Kemdiktisaintek |
| Auth | `@nestjs/jwt`, argon2 (hash password), otplib (2FA TOTP) | |
| File | Disk lokal privat atau S3-compatible (MinIO) | CV, dokumen legalitas, hasil ekspor |
| Test | Jest + Supertest (backend), Vitest + Testing Library (frontend) | |
| Dokumentasi API | `@nestjs/swagger` (OpenAPI di `/api/docs`) | |

Kenapa NestJS, bukan Express polos: aplikasi ini punya 4 peran, banyak modul, dan banyak aturan akses; NestJS memberi struktur modul, dependency injection, guard, dan pipe validasi bawaan sehingga aturan seperti "job portal terkunci" ditempatkan di satu guard dan dipakai ulang. Kenapa Prisma: tipe TypeScript otomatis dari skema dan migration yang dapat dilacak. Jika tim lebih nyaman dengan Express + Knex/TypeORM, struktur modul di bawah tetap berlaku; tanyakan ke user sebelum mengganti.

**Satu sumber aturan bisnis:** semua tulis ke database lewat service NestJS. Worker BullMQ memakai service yang sama (satu codebase, beda entrypoint), bukan menulis query sendiri.

## 2. Diagram komponen

```mermaid
flowchart LR
    U[Browser<br/>React SPA] -- HTTPS REST /api/v1 --> API[NestJS API<br/>+ Socket.IO gateway]
    U -- WebSocket --> API
    API --> DB[(MySQL 8)]
    API --> R[(Redis<br/>BullMQ + cache + socket adapter)]
    API --> FS[(Storage privat<br/>CV, dokumen, ekspor)]
    R --> WK[NestJS Worker<br/>BullMQ processors + scheduler]
    WK --> DB
    WK --> FS
    WK -- emit via redis-emitter --> R
    WK --> SMTP[SMTP]
    WK --> WA[Provider WhatsApp]
    WA -- webhook status --> API
```

Dua proses dari satu codebase:
- `api` — HTTP + Socket.IO. Bisa diskalakan horizontal; Redis adapter menyinkronkan room antar-instance.
- `worker` — memproses antrean dan job terjadwal. Mengirim event ke klien lewat `@socket.io/redis-emitter` tanpa membuka port.

## 3. Struktur folder (monorepo pnpm workspaces)

```
tracer/
├── apps/
│   ├── api/                          # NestJS
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   ├── src/
│   │   │   ├── main.ts               # entrypoint HTTP + WS
│   │   │   ├── worker.ts             # entrypoint worker BullMQ
│   │   │   ├── common/
│   │   │   │   ├── guards/           # JwtAuthGuard, RolesGuard, ActiveAccountGuard, TracerCompletedGuard, CompanyApprovedGuard
│   │   │   │   ├── decorators/       # @Roles(), @CurrentUser(), @RequireTracer(), @RequireApprovedCompany()
│   │   │   │   ├── filters/          # AppExceptionFilter → format error {code, message, meta}
│   │   │   │   ├── state-machines/   # tracer-response, company, job-posting, application, interview
│   │   │   │   └── admin-scope.ts    # helper filter Prisma where berdasarkan admin_scopes
│   │   │   ├── prisma/               # PrismaService + extension enkripsi kolom & soft delete
│   │   │   ├── modules/
│   │   │   │   ├── auth/             # login, refresh, aktivasi, OTP, lupa password, consent
│   │   │   │   ├── master/           # jurusan (prodi), skill, gaji, UMP, settings
│   │   │   │   ├── admins/           # admin tracer & scope
│   │   │   │   ├── alumni/           # impor Excel/CSV, generate akun
│   │   │   │   ├── questionnaires/   # kuesioner, versi, kondisi
│   │   │   │   ├── tracer/           # periode, respons, autosave, submit, monitoring, reminder
│   │   │   │   ├── profile/          # profil, skill, sertifikasi, dokumen
│   │   │   │   ├── career/           # riwayat karir + IkuCalculator
│   │   │   │   ├── companies/        # registrasi, verifikasi, anggota
│   │   │   │   ├── jobs/             # lowongan
│   │   │   │   ├── applications/     # lamaran & ATS, wawancara
│   │   │   │   ├── talents/          # talent search & undangan
│   │   │   │   ├── chat/             # percakapan + ChatGateway (Socket.IO)
│   │   │   │   ├── notifications/    # in-app + dispatcher email/WA
│   │   │   │   ├── messaging/        # outbound_messages, template, processor email & WA
│   │   │   │   ├── reports/          # dasbor & statistik
│   │   │   │   ├── exports/          # ekspor Kemdikti + formatters/
│   │   │   │   ├── integrations/     # webhook WA
│   │   │   │   └── audit/            # interceptor audit log
│   │   │   └── jobs/                 # definisi queue & jadwal
│   │   └── test/                     # e2e Supertest
│   └── web/                          # React
│       └── src/
│           ├── app/                  # router, providers, guard rute per role
│           ├── features/             # auth, tracer, jobs, applications, ats, talent, chat, career, admin, reports
│           ├── components/ui/
│           ├── lib/api.ts            # axios + refresh token interceptor
│           └── lib/socket.ts
└── packages/
    └── shared/                       # enum & tipe DTO dipakai api + web (ApplicationStatus, TracerStatus, ErrorCode)
```

Setiap modul NestJS berisi `*.controller.ts` (per peran bila perlu: `admin-tracer.controller.ts`, `alumni-tracer.controller.ts`), `*.service.ts`, `dto/`, dan `*.processor.ts` bila punya job antrean.

## 4. Autentikasi & otorisasi

- **Login** → access token JWT (15 menit, dikirim di body, disimpan di memori React) + refresh token (acak 64 byte, cookie `httpOnly; Secure; SameSite=Strict`, berlaku 7 hari, hash disimpan di `refresh_tokens`, dirotasi setiap dipakai). Reuse refresh token lama → semua token user dicabut (deteksi pencurian).
- **Suspend / ganti password** → `refresh_tokens.revoked_at` diisi untuk semua token user; `ActiveAccountGuard` mengecek `users.status` (di-cache Redis 60 detik) sehingga access token yang tersisa ikut tertolak.
- **Socket.IO** → klien mengirim access token di `auth.token` saat handshake; gateway memverifikasi JWT dan memasukkan socket ke room `user:{id}`, `company:{id}` (employer), dan `admin-period:{id}` saat membuka dasbor monitoring (setelah dicek scope-nya).
- **Urutan guard global:** `JwtAuthGuard` → `ActiveAccountGuard` → `RolesGuard` (`@Roles('alumni')`) → guard fitur (`TracerCompletedGuard`, `CompanyApprovedGuard`) → pengecekan kepemilikan/scope di service.
- **Scope Admin Tracer:** service mengambil `admin_scopes` user lalu menambahkan `where` Prisma (`alumni: { studyProgramId: { in: [...] } }`) lewat helper `admin-scope.ts`. Jangan mengandalkan filter dari frontend.
- **Webhook provider WA** → verifikasi signature/token provider sebelum memperbarui `outbound_messages`.

## 5. Daftar endpoint API (v1)

Penanda: 🔒T = `TracerCompletedGuard`, 🔒C = `CompanyApprovedGuard`.

### Auth (publik)
| Metode | Path | Alur |
|---|---|---|
| POST | `/auth/login` | B4 |
| POST | `/auth/refresh` | rotasi refresh token |
| POST | `/auth/logout` | cabut refresh token |
| GET | `/auth/me` | user, role, `tracer_completed`, `company_status` |
| GET | `/auth/activation/:token` | B4 cek token |
| POST | `/auth/activation/:token` | B4 set password |
| POST | `/auth/otp/send`, `/auth/otp/verify` | B4 |
| POST | `/auth/consents` | B4 |
| POST | `/auth/forgot`, `/auth/reset` | B5 |
| POST | `/auth/2fa/setup`, `/auth/2fa/verify` | A1 (admin) |
| POST | `/employer/register` | D1 |

### Super Admin `/super-admin`
`study-programs` (jurusan), `skills`, `salary-ranges`, `minimum-wages` (CRUD) · `admins` (CRUD + scopes) · `integrations` (CRUD + `POST :id/test`) · `export-mappings` · `message-templates` · `settings` · `audit-logs` (GET) · `dashboard` (GET) · `queues` (GET status antrean gagal, POST retry)

### Admin Tracer `/admin`
| Metode | Path | Alur |
|---|---|---|
| GET | `/admin/import-template` | B1 |
| POST | `/admin/import-batches` (multipart) | B1 unggah |
| GET | `/admin/import-batches/:id` | B1 status & pratinjau |
| POST | `/admin/import-batches/:id/confirm`, `/cancel` | B1 |
| GET | `/admin/import-batches/:id/errors` | B1 unduh error |
| GET | `/admin/alumni` | daftar + filter status akun, kontak, tracer |
| POST | `/admin/accounts/generate` | B3 |
| POST | `/admin/accounts/resend` | B3 |
| CRUD | `/admin/questionnaires` (+ sections, questions, options, conditions) | C1 |
| POST | `/admin/questionnaires/:id/duplicate` | C1 versi baru |
| CRUD | `/admin/tracer-periods`; POST `:id/activate`, `:id/close` | C1 |
| GET | `/admin/tracer-periods/:id/monitoring` | C3 |
| POST | `/admin/tracer-periods/:id/reminders` | C3 |
| GET | `/admin/reminder-campaigns` | C3 |
| POST | `/admin/tracer-responses/:id/reopen` | C4 |
| GET | `/admin/companies?status=pending` | D2 |
| POST | `/admin/companies/:id/approve`, `/reject`, `/suspend`, `/restore` | D2 |
| GET | `/admin/message-reports`; POST `:id/resolve` | E5 |
| GET | `/admin/reports/summary`, `/admin/reports/iku` | G1 |
| POST | `/admin/exports`; GET `/admin/exports/:id`, `/admin/exports/:id/download` | G2 |

### Alumni `/alumni`
| Metode | Path | Alur |
|---|---|---|
| GET | `/alumni/tracer/current` | C2 periode & respons aktif |
| PUT | `/alumni/tracer/:responseId/answers` | C2 autosave per bagian |
| POST | `/alumni/tracer/:responseId/submit` | C2 |
| GET/PUT | `/alumni/profile` | F1 |
| CRUD | `/alumni/skills`, `/alumni/certifications`, `/alumni/documents` | F1 |
| CRUD | `/alumni/career-entries` | F2 |
| GET | `/alumni/jobs` 🔒T, `/alumni/jobs/:id` 🔒T | E2 |
| POST | `/alumni/jobs/:id/apply` 🔒T | E2 |
| GET | `/alumni/applications` 🔒T | E2 |
| POST | `/alumni/applications/:id/withdraw` 🔒T | E2 |
| POST | `/alumni/interviews/:id/confirm`, `/reschedule` 🔒T | E3 |
| GET | `/alumni/invitations` 🔒T; POST `:id/accept`, `/decline` | E4 |

### Employer `/employer`
| Metode | Path | Alur |
|---|---|---|
| GET/PUT | `/employer/company`; POST `/employer/company/submit` | D1 / ajukan ulang |
| CRUD | `/employer/company/documents`, `/employer/company/members` | D1 |
| CRUD | `/employer/jobs` 🔒C; POST `:id/publish`, `:id/close`, `:id/reopen` | E1 |
| GET | `/employer/jobs/:id/applications` 🔒C | E3 |
| GET | `/employer/applications/:id` 🔒C (auto `reviewed`) | E3 |
| POST | `/employer/applications/:id/status` 🔒C | E3 |
| POST | `/employer/applications/:id/interviews` 🔒C | E3 |
| GET | `/employer/talents` 🔒C | E4 |
| POST | `/employer/talents/:alumniId/invite` 🔒C | E4 |

### Bersama
| Metode | Path | Keterangan |
|---|---|---|
| GET | `/conversations`, `/conversations/:id/messages` | E5 (riwayat, paginasi cursor) |
| POST | `/conversations/:id/messages` | E5 (alternatif REST bila socket putus) |
| POST | `/messages/:id/report` | E5 |
| GET | `/notifications`; POST `/notifications/read-all` | H |
| GET | `/files/:signed` | unduh file privat (URL bertanda tangan) |
| POST | `/webhooks/whatsapp` | status pengiriman dari provider |

Format error konsisten (dibuat oleh `AppExceptionFilter`):
```json
{ "code": "TRACER_NOT_COMPLETED", "message": "Selesaikan kuesioner tracer study untuk membuka job portal.", "meta": { "tracer_period_id": 12 } }
```
Kode penting (enum `ErrorCode` di `packages/shared`): `TRACER_NOT_COMPLETED`, `COMPANY_NOT_APPROVED`, `ACCOUNT_NOT_ACTIVE`, `INVALID_STATUS_TRANSITION`, `JOB_CLOSED`, `ALREADY_APPLIED`, `TOKEN_EXPIRED`, `RATE_LIMITED`.

React memasang interceptor: 401 → coba `/auth/refresh` sekali lalu ulangi request, gagal → login; 403 `TRACER_NOT_COMPLETED` → `/tracer`; 403 `COMPANY_NOT_APPROVED` → halaman status perusahaan.

Rate limit memakai `@nestjs/throttler` dengan storage Redis: login 5/menit per IP+username, OTP 5/jam, lupa password 3/jam, undangan talent 50/hari per perusahaan.

## 6. Event realtime (Socket.IO)

Service memanggil `RealtimeService.emit(rooms, event, data)`. Di proses `api` ini memakai server Socket.IO langsung; di proses `worker` memakai redis-emitter. Klien tidak pernah mengirim event yang mengubah data kecuali `message:send` (chat), yang diproses oleh `ChatGateway` lewat `ChatService` yang sama dengan endpoint REST.

| Event | Arah | Room | Dipicu oleh |
|---|---|---|---|
| `message:send` | klien → server | – | E5 kirim pesan (ack berisi pesan tersimpan / error) |
| `message:new` | server → klien | `user:{penerima}` | E5 |
| `message:read` | server → klien | `user:{pengirim}` | E5 baca |
| `notification:new` | server → klien | `user:{id}` | setiap notifikasi in-app |
| `application:status` | server → klien | `user:{alumni}` | E3 ubah status |
| `application:new` | server → klien | `company:{id}` | E2 lamaran baru |
| `tracer:progress` | server → klien | `admin-period:{periodId}` | C2 autosave/submit |
| `import:progress` | server → klien | `user:{admin}` | B1 |
| `export:ready` | server → klien | `user:{admin}` | G2 |

## 7. Queue & scheduler (BullMQ)

| Queue | Processor | Catatan |
|---|---|---|
| `mail` | kirim email via Nodemailer, update `outbound_messages` | retry 3x, backoff eksponensial |
| `whatsapp` | panggil API provider | limiter BullMQ sesuai kuota provider (mis. 20/menit) |
| `imports` | validasi & simpan batch impor (B1) | baca Excel secara stream, tulis per 500 baris dalam transaksi |
| `exports` | ekspor Kemdikti & laporan (G2) | |
| `tracer` | buat `tracer_responses` massal saat periode aktif, hitung ulang IKU | |
| `notifications` | email ringkasan chat belum dibaca (delay 10 menit) | job dibatalkan bila pesan sudah dibaca |

Job terjadwal (BullMQ repeatable job di proses `worker`, agar tidak dobel saat `api` diskalakan):

| Jadwal | Job |
|---|---|
| Tiap 5 menit | `dispatch-scheduled-reminders` |
| Harian 00:10 | `close-expired-job-postings`, `expire-activation-tokens`, `expire-job-invitations` |
| Harian 01:00 | `mark-conversations-read-only`, `purge-unverified-employers`, `purge-expired-exports`, `purge-expired-refresh-tokens` |
| Bulanan | `remind-career-confirmation` |
| Tiap 5 menit | `close-ended-tracer-periods` (periode yang `ends_at` sudah lewat) |

## 8. Lingkungan pengembangan

`docker-compose.yml`: `mysql:8`, `redis:7`, `mailpit` (tangkap email lokal), `minio` (opsional). Jalankan aplikasi di host:

```
pnpm install
pnpm --filter api prisma migrate dev
pnpm --filter api prisma db seed
pnpm --filter api start:dev        # API + Socket.IO
pnpm --filter api start:worker     # BullMQ worker
pnpm --filter web dev              # React (Vite)
```

Variabel lingkungan penting: `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `REFRESH_TOKEN_TTL_DAYS`, `FIELD_ENCRYPTION_KEY` (32 byte, AES-256-GCM untuk kolom terenkripsi), `SMTP_*`, `WA_DRIVER` (`log` di lokal, `cloud_api`/`fonnte`/`wablas` di produksi), `WA_*`, `STORAGE_DRIVER`, `APP_URL`, `WEB_URL`.
