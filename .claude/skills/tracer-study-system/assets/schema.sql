-- =====================================================================
-- Skema database Sistem Tracer Study & Portal Rekrutmen
-- Target: MySQL 8.0+ (utf8mb4). Backend Node.js (NestJS + Prisma).
-- Dipakai sebagai acuan untuk apps/api/prisma/schema.prisma.
-- Antrean (BullMQ) & cache ada di Redis, jadi tidak ada tabel jobs/cache.
-- Kolom turunan (graduation_year, contact_missing, current_marker) diisi oleh
-- service, bukan generated column, karena Prisma Migrate tidak mendukungnya.
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- 1. Pengguna, peran & akses
-- ---------------------------------------------------------------------

CREATE TABLE users (
    id                    BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name                  VARCHAR(150) NOT NULL,
    username              VARCHAR(50)  NULL UNIQUE,          -- NIM untuk alumni
    email                 VARCHAR(150) NULL UNIQUE,
    phone                 VARCHAR(20)  NULL,                 -- format 62xxxxxxxxxx
    password              VARCHAR(255) NULL,                 -- NULL sampai aktivasi
    role                  ENUM('super_admin','admin_tracer','alumni','employer') NOT NULL,
    status                ENUM('pending_activation','active','suspended') NOT NULL DEFAULT 'pending_activation',
    must_change_password  BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified_at     TIMESTAMP NULL,
    phone_verified_at     TIMESTAMP NULL,
    two_factor_secret     TEXT NULL,                         -- terenkripsi
    failed_login_count    TINYINT UNSIGNED NOT NULL DEFAULT 0,
    locked_until          TIMESTAMP NULL,
    last_login_at         TIMESTAMP NULL,
    remember_token        VARCHAR(100) NULL,
    created_at            TIMESTAMP NULL,
    updated_at            TIMESTAMP NULL,
    deleted_at            TIMESTAMP NULL,
    INDEX idx_users_role_status (role, status)
);

-- Jurusan = program studi; Politeknik TEDC tidak memakai fakultas.
CREATE TABLE study_programs (
    id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    pddikti_code  VARCHAR(20)  NOT NULL UNIQUE,              -- kode prodi PDDikti
    name          VARCHAR(150) NOT NULL,
    level         ENUM('D3','D4','S1','S2','S3','Profesi') NOT NULL,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMP NULL,
    updated_at    TIMESTAMP NULL,
    deleted_at    TIMESTAMP NULL
);

CREATE TABLE admin_scopes (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id           BIGINT UNSIGNED NOT NULL,
    scope_level       ENUM('universitas','prodi') NOT NULL,              -- prodi = jurusan
    study_program_id  BIGINT UNSIGNED NULL,                  -- wajib jika jurusan
    created_at        TIMESTAMP NULL,
    updated_at        TIMESTAMP NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (study_program_id) REFERENCES study_programs(id)
);

CREATE TABLE refresh_tokens (
    id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      BIGINT UNSIGNED NOT NULL,
    token_hash   CHAR(64) NOT NULL UNIQUE,                   -- sha256; token asli hanya di cookie httpOnly
    family_id    CHAR(36) NOT NULL,                          -- rantai rotasi; reuse token lama → cabut satu family
    expires_at   TIMESTAMP NOT NULL,
    revoked_at   TIMESTAMP NULL,
    replaced_by  BIGINT UNSIGNED NULL,
    ip_address   VARCHAR(45) NULL,
    user_agent   VARCHAR(255) NULL,
    created_at   TIMESTAMP NULL,
    INDEX idx_refresh_user (user_id, revoked_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE password_reset_tokens (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     BIGINT UNSIGNED NOT NULL,
    token_hash  CHAR(64) NOT NULL UNIQUE,
    expires_at  TIMESTAMP NOT NULL,                          -- 60 menit
    used_at     TIMESTAMP NULL,
    created_at  TIMESTAMP NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE account_activations (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     BIGINT UNSIGNED NOT NULL,
    token_hash  CHAR(64) NOT NULL UNIQUE,                    -- sha256 token, token asli hanya di tautan
    expires_at  TIMESTAMP NOT NULL,
    used_at     TIMESTAMP NULL,
    revoked_at  TIMESTAMP NULL,
    created_at  TIMESTAMP NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE otp_codes (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     BIGINT UNSIGNED NOT NULL,
    channel     ENUM('email','whatsapp') NOT NULL,
    target      VARCHAR(150) NOT NULL,                       -- email/HP yang diverifikasi
    code_hash   VARCHAR(255) NOT NULL,
    attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
    expires_at  TIMESTAMP NOT NULL,
    verified_at TIMESTAMP NULL,
    created_at  TIMESTAMP NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE consents (
    id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id       BIGINT UNSIGNED NOT NULL,
    type          VARCHAR(50) NOT NULL,                      -- 'data_processing', 'talent_visibility'
    text_version  VARCHAR(20) NOT NULL,
    agreed_at     TIMESTAMP NOT NULL,
    ip_address    VARCHAR(45) NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 2. Master data alumni & impor
-- ---------------------------------------------------------------------

CREATE TABLE import_batches (
    id                 BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uploaded_by        BIGINT UNSIGNED NOT NULL,
    source             ENUM('file') NOT NULL DEFAULT 'file',
    file_path          VARCHAR(255) NULL,
    status             ENUM('validating','preview','importing','completed','failed','cancelled') NOT NULL DEFAULT 'validating',
    total_rows         INT UNSIGNED NOT NULL DEFAULT 0,
    new_rows           INT UNSIGNED NOT NULL DEFAULT 0,
    updated_rows       INT UNSIGNED NOT NULL DEFAULT 0,
    failed_rows        INT UNSIGNED NOT NULL DEFAULT 0,
    error_report_path  VARCHAR(255) NULL,
    preview_payload    JSON NULL,                            -- ringkasan pratinjau
    completed_at       TIMESTAMP NULL,
    created_at         TIMESTAMP NULL,
    updated_at         TIMESTAMP NULL,
    FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE TABLE alumni (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id           BIGINT UNSIGNED NULL UNIQUE,           -- NULL sampai akun digenerate
    study_program_id  BIGINT UNSIGNED NOT NULL,
    nim               VARCHAR(30)  NOT NULL,
    name              VARCHAR(150) NOT NULL,
    email             VARCHAR(150) NULL,
    phone             VARCHAR(20)  NULL,
    gender            ENUM('L','P') NULL,
    entry_year        YEAR NULL,
    graduation_date   DATE NOT NULL,
    graduation_year   YEAR NOT NULL,                         -- = YEAR(graduation_date), diisi service
    gpa               DECIMAL(3,2) NULL,
    contact_missing   BOOLEAN NOT NULL DEFAULT FALSE,        -- email & phone kosong, diisi service
    -- preferensi karir
    headline          VARCHAR(200) NULL,
    summary           TEXT NULL,
    province          VARCHAR(100) NULL,
    city              VARCHAR(100) NULL,
    open_to_work      BOOLEAN NOT NULL DEFAULT FALSE,
    talent_visible    BOOLEAN NOT NULL DEFAULT FALSE,
    profile_completeness TINYINT UNSIGNED NOT NULL DEFAULT 0,
    import_batch_id   BIGINT UNSIGNED NULL,
    created_at        TIMESTAMP NULL,
    updated_at        TIMESTAMP NULL,
    deleted_at        TIMESTAMP NULL,
    UNIQUE KEY uq_alumni_nim_prodi (nim, study_program_id),
    INDEX idx_alumni_prodi_year (study_program_id, graduation_year),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (study_program_id) REFERENCES study_programs(id),
    FOREIGN KEY (import_batch_id) REFERENCES import_batches(id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- 3. Profil profesional
-- ---------------------------------------------------------------------

CREATE TABLE skills (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL UNIQUE,
    created_at  TIMESTAMP NULL,
    updated_at  TIMESTAMP NULL
);

CREATE TABLE alumni_skills (
    alumni_id  BIGINT UNSIGNED NOT NULL,
    skill_id   BIGINT UNSIGNED NOT NULL,
    level      ENUM('dasar','menengah','mahir') NULL,
    PRIMARY KEY (alumni_id, skill_id),
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);

CREATE TABLE alumni_certifications (
    id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    alumni_id        BIGINT UNSIGNED NOT NULL,
    name             VARCHAR(200) NOT NULL,
    issuer           VARCHAR(200) NULL,
    issued_at        DATE NULL,
    expires_at       DATE NULL,
    credential_url   VARCHAR(255) NULL,
    file_path        VARCHAR(255) NULL,
    created_at       TIMESTAMP NULL,
    updated_at       TIMESTAMP NULL,
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
);

CREATE TABLE alumni_documents (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    alumni_id   BIGINT UNSIGNED NOT NULL,
    type        ENUM('cv','portfolio','transcript','other') NOT NULL,
    title       VARCHAR(150) NOT NULL,
    file_path   VARCHAR(255) NOT NULL,                       -- disk privat
    mime_type   VARCHAR(100) NOT NULL,
    size_bytes  INT UNSIGNED NOT NULL,
    is_primary  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP NULL,
    updated_at  TIMESTAMP NULL,
    deleted_at  TIMESTAMP NULL,                              -- soft delete: snapshot lamaran tetap valid
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 4. Referensi IKU & riwayat karir
-- ---------------------------------------------------------------------

CREATE TABLE salary_ranges (
    id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    label         VARCHAR(100) NOT NULL,                     -- "Rp3–5 juta"
    min_amount    BIGINT UNSIGNED NOT NULL,
    max_amount    BIGINT UNSIGNED NULL,                      -- NULL = tak terbatas
    kemdikti_code VARCHAR(20) NULL,
    sort_order    SMALLINT UNSIGNED NOT NULL DEFAULT 0
);

CREATE TABLE regional_minimum_wages (
    id        BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    province  VARCHAR(100) NOT NULL,
    year      YEAR NOT NULL,
    amount    BIGINT UNSIGNED NOT NULL,                      -- UMP rupiah/bulan
    UNIQUE KEY uq_ump (province, year)
);

CREATE TABLE career_entries (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    alumni_id           BIGINT UNSIGNED NOT NULL,
    activity_type       ENUM('bekerja','wiraswasta','studi_lanjut','mencari_kerja') NOT NULL,
    employment_type     ENUM('full_time','part_time','kontrak','magang','freelance') NULL,
    organization_name   VARCHAR(200) NULL,                   -- perusahaan / usaha / kampus
    position            VARCHAR(150) NULL,                   -- jabatan / program studi lanjut
    organization_level  ENUM('lokal','nasional','multinasional') NULL,
    salary_range_id     BIGINT UNSIGNED NULL,
    salary_amount       BIGINT UNSIGNED NULL,                -- opsional, nilai pasti
    field_relevance     ENUM('tinggi','sedang','rendah') NULL,
    province            VARCHAR(100) NULL,
    start_date          DATE NOT NULL,
    end_date            DATE NULL,
    is_current          BOOLEAN NOT NULL DEFAULT FALSE,
    source              ENUM('manual','questionnaire','hired') NOT NULL DEFAULT 'manual',
    tracer_response_id  BIGINT UNSIGNED NULL,
    job_application_id  BIGINT UNSIGNED NULL,
    created_at          TIMESTAMP NULL,
    updated_at          TIMESTAMP NULL,
    deleted_at          TIMESTAMP NULL,
    -- Satu current per alumni: service mengisi alumni_id saat entri current & tidak terhapus, NULL selain itu
    current_marker      BIGINT UNSIGNED NULL,
    UNIQUE KEY uq_career_one_current (current_marker),
    INDEX idx_career_alumni_start (alumni_id, start_date),
    -- Tanpa CASCADE: alumni memakai soft delete, riwayat karir harus tetap ada untuk data IKU.
    FOREIGN KEY (alumni_id) REFERENCES alumni(id),
    FOREIGN KEY (salary_range_id) REFERENCES salary_ranges(id)
    -- FK tracer_response_id & job_application_id ditambahkan setelah tabelnya dibuat (lihat bawah)
);

CREATE TABLE alumni_iku_snapshots (
    alumni_id              BIGINT UNSIGNED PRIMARY KEY,      -- cache, dihitung ulang tiap perubahan karir/kuesioner
    current_activity       ENUM('bekerja','wiraswasta','studi_lanjut','mencari_kerja','belum_diketahui') NOT NULL,
    first_job_start_date   DATE NULL,
    waiting_months         SMALLINT NULL,                    -- masa tunggu kerja pertama
    field_relevance        ENUM('tinggi','sedang','rendah') NULL,
    salary_range_id        BIGINT UNSIGNED NULL,
    meets_salary_threshold BOOLEAN NULL,                     -- gaji ≥ pengali × UMP
    counts_for_iku1        BOOLEAN NOT NULL DEFAULT FALSE,
    calculated_at          TIMESTAMP NOT NULL,
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 5. Kuesioner & periode tracer
-- ---------------------------------------------------------------------

CREATE TABLE questionnaires (
    id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title         VARCHAR(200) NOT NULL,
    type          ENUM('kemdikti','internal') NOT NULL,
    version       SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    parent_id     BIGINT UNSIGNED NULL,                      -- versi sebelumnya
    is_locked     BOOLEAN NOT NULL DEFAULT FALSE,
    created_by    BIGINT UNSIGNED NOT NULL,
    created_at    TIMESTAMP NULL,
    updated_at    TIMESTAMP NULL,
    FOREIGN KEY (parent_id) REFERENCES questionnaires(id),
    FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE questionnaire_sections (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    questionnaire_id  BIGINT UNSIGNED NOT NULL,
    title             VARCHAR(200) NOT NULL,
    description       TEXT NULL,
    sort_order        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    FOREIGN KEY (questionnaire_id) REFERENCES questionnaires(id) ON DELETE CASCADE
);

CREATE TABLE questions (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    questionnaire_id  BIGINT UNSIGNED NOT NULL,
    section_id        BIGINT UNSIGNED NOT NULL,
    code              VARCHAR(30) NULL,                      -- kode variabel Kemdikti, mis. f8, f502
    type              ENUM('short_text','long_text','number','date','single_choice','multiple_choice','scale','dropdown') NOT NULL,
    text              TEXT NOT NULL,
    help_text         TEXT NULL,
    is_required       BOOLEAN NOT NULL DEFAULT TRUE,
    validation        JSON NULL,                             -- {min, max, regex}
    maps_to           VARCHAR(50) NULL,                      -- field career_entries yang diisi, mis. 'activity_type'
    sort_order        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY uq_question_code (questionnaire_id, code),
    FOREIGN KEY (questionnaire_id) REFERENCES questionnaires(id) ON DELETE CASCADE,
    FOREIGN KEY (section_id) REFERENCES questionnaire_sections(id) ON DELETE CASCADE
);

CREATE TABLE question_options (
    id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    question_id  BIGINT UNSIGNED NOT NULL,
    label        VARCHAR(255) NOT NULL,
    value        VARCHAR(50) NOT NULL,                       -- nilai yang diekspor
    sort_order   SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
);

CREATE TABLE question_conditions (
    id                     BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    question_id            BIGINT UNSIGNED NOT NULL,         -- pertanyaan yang ditampilkan
    depends_on_question_id BIGINT UNSIGNED NOT NULL,
    operator               ENUM('equals','not_equals','in','not_in','answered') NOT NULL,
    value                  JSON NULL,
    group_no               TINYINT UNSIGNED NOT NULL DEFAULT 1, -- kondisi satu grup = AND, antar grup = OR
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
    FOREIGN KEY (depends_on_question_id) REFERENCES questions(id) ON DELETE CASCADE
);

CREATE TABLE tracer_periods (
    id                    BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name                  VARCHAR(150) NOT NULL,             -- "Tracer Study 2026 – Lulusan 2025"
    questionnaire_id      BIGINT UNSIGNED NOT NULL,
    graduation_year_from  YEAR NOT NULL,
    graduation_year_to    YEAR NOT NULL,
    starts_at             DATETIME NOT NULL,
    ends_at               DATETIME NOT NULL,
    is_mandatory          BOOLEAN NOT NULL DEFAULT TRUE,
    status                ENUM('draft','active','closed') NOT NULL DEFAULT 'draft',
    auto_reminder_days    JSON NULL,                         -- mis. [7,14,-3]
    created_by            BIGINT UNSIGNED NOT NULL,
    created_at            TIMESTAMP NULL,
    updated_at            TIMESTAMP NULL,
    FOREIGN KEY (questionnaire_id) REFERENCES questionnaires(id),
    FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE tracer_period_study_programs (                  -- kosong = semua prodi
    tracer_period_id  BIGINT UNSIGNED NOT NULL,
    study_program_id  BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (tracer_period_id, study_program_id),
    FOREIGN KEY (tracer_period_id) REFERENCES tracer_periods(id) ON DELETE CASCADE,
    FOREIGN KEY (study_program_id) REFERENCES study_programs(id) ON DELETE CASCADE
);

CREATE TABLE tracer_responses (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tracer_period_id  BIGINT UNSIGNED NOT NULL,
    alumni_id         BIGINT UNSIGNED NOT NULL,
    status            ENUM('belum_mengisi','sedang_mengisi','selesai') NOT NULL DEFAULT 'belum_mengisi',
    started_at        TIMESTAMP NULL,
    last_saved_at     TIMESTAMP NULL,
    submitted_at      TIMESTAMP NULL,                        -- pernah selesai → gate job portal
    reopened_at       TIMESTAMP NULL,
    reopened_by       BIGINT UNSIGNED NULL,
    reopen_reason     VARCHAR(255) NULL,
    last_reminded_at  TIMESTAMP NULL,
    created_at        TIMESTAMP NULL,
    updated_at        TIMESTAMP NULL,
    UNIQUE KEY uq_response (tracer_period_id, alumni_id),
    INDEX idx_response_status (tracer_period_id, status),
    FOREIGN KEY (tracer_period_id) REFERENCES tracer_periods(id) ON DELETE CASCADE,
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
    FOREIGN KEY (reopened_by) REFERENCES users(id)
);

CREATE TABLE tracer_answers (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tracer_response_id  BIGINT UNSIGNED NOT NULL,
    question_id         BIGINT UNSIGNED NOT NULL,
    value_text          TEXT NULL,
    value_number        DECIMAL(15,2) NULL,
    value_date          DATE NULL,
    value_options       JSON NULL,                           -- array question_options.id
    updated_at          TIMESTAMP NULL,
    UNIQUE KEY uq_answer (tracer_response_id, question_id),
    FOREIGN KEY (tracer_response_id) REFERENCES tracer_responses(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES questions(id)
);

-- ---------------------------------------------------------------------
-- 6. Pesan keluar, template & reminder
-- ---------------------------------------------------------------------

CREATE TABLE message_templates (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code        VARCHAR(50) NOT NULL,                        -- 'activation', 'tracer_reminder', 'ats_interview'
    channel     ENUM('email','whatsapp') NOT NULL,
    subject     VARCHAR(200) NULL,
    body        TEXT NOT NULL,                               -- placeholder {{nama}}, {{tautan}}
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMP NULL,
    updated_at  TIMESTAMP NULL,
    UNIQUE KEY uq_template (code, channel)
);

CREATE TABLE reminder_campaigns (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    tracer_period_id  BIGINT UNSIGNED NOT NULL,
    sent_by           BIGINT UNSIGNED NULL,                  -- NULL = otomatis terjadwal
    channels          JSON NOT NULL,                         -- ["email","whatsapp"]
    target_statuses   JSON NOT NULL,                         -- ["belum_mengisi"]
    filters           JSON NULL,                             -- prodi, tahun lulus
    target_count      INT UNSIGNED NOT NULL DEFAULT 0,
    queued_count      INT UNSIGNED NOT NULL DEFAULT 0,
    skipped_count     INT UNSIGNED NOT NULL DEFAULT 0,
    failed_count      INT UNSIGNED NOT NULL DEFAULT 0,
    created_at        TIMESTAMP NULL,
    FOREIGN KEY (tracer_period_id) REFERENCES tracer_periods(id) ON DELETE CASCADE,
    FOREIGN KEY (sent_by) REFERENCES users(id)
);

CREATE TABLE outbound_messages (
    id                    BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id               BIGINT UNSIGNED NULL,
    channel               ENUM('email','whatsapp') NOT NULL,
    purpose               ENUM('activation','password_reset','otp','tracer_reminder','notification','other') NOT NULL,
    recipient             VARCHAR(150) NOT NULL,
    template_id           BIGINT UNSIGNED NULL,
    reminder_campaign_id  BIGINT UNSIGNED NULL,
    status                ENUM('queued','sent','delivered','failed','skipped') NOT NULL DEFAULT 'queued',
    provider_message_id   VARCHAR(100) NULL,
    error_message         VARCHAR(500) NULL,
    sent_at               TIMESTAMP NULL,
    created_at            TIMESTAMP NULL,
    updated_at            TIMESTAMP NULL,
    INDEX idx_outbound_user_channel (user_id, channel, purpose, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (template_id) REFERENCES message_templates(id),
    FOREIGN KEY (reminder_campaign_id) REFERENCES reminder_campaigns(id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- 7. Perusahaan
-- ---------------------------------------------------------------------

CREATE TABLE companies (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name              VARCHAR(200) NOT NULL,
    industry          VARCHAR(100) NULL,
    nib               VARCHAR(30)  NULL UNIQUE,
    npwp              VARCHAR(30)  NULL,
    address           TEXT NULL,
    city              VARCHAR(100) NULL,
    province          VARCHAR(100) NULL,
    website           VARCHAR(200) NULL,
    logo_path         VARCHAR(255) NULL,
    description       TEXT NULL,
    status            ENUM('draft','pending','approved','rejected','suspended') NOT NULL DEFAULT 'draft',
    rejection_reason  VARCHAR(500) NULL,
    verified_by       BIGINT UNSIGNED NULL,
    verified_at       TIMESTAMP NULL,
    created_at        TIMESTAMP NULL,
    updated_at        TIMESTAMP NULL,
    deleted_at        TIMESTAMP NULL,
    INDEX idx_company_status (status),
    FOREIGN KEY (verified_by) REFERENCES users(id)
);

CREATE TABLE company_users (
    company_id  BIGINT UNSIGNED NOT NULL,
    user_id     BIGINT UNSIGNED NOT NULL UNIQUE,             -- satu user employer = satu perusahaan
    role        ENUM('owner','recruiter') NOT NULL DEFAULT 'recruiter',
    created_at  TIMESTAMP NULL,
    PRIMARY KEY (company_id, user_id),
    FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE company_documents (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    company_id  BIGINT UNSIGNED NOT NULL,
    type        ENUM('nib','akta','npwp','siup','other') NOT NULL,
    file_path   VARCHAR(255) NOT NULL,
    created_at  TIMESTAMP NULL,
    FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);

CREATE TABLE company_verification_logs (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    company_id  BIGINT UNSIGNED NOT NULL,
    from_status VARCHAR(20) NULL,
    to_status   VARCHAR(20) NOT NULL,
    reason      VARCHAR(500) NULL,
    actor_id    BIGINT UNSIGNED NULL,
    created_at  TIMESTAMP NULL,
    FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users(id)
);

-- ---------------------------------------------------------------------
-- 8. Lowongan, lamaran & ATS
-- ---------------------------------------------------------------------

CREATE TABLE job_postings (
    id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    company_id       BIGINT UNSIGNED NOT NULL,
    created_by       BIGINT UNSIGNED NOT NULL,
    title            VARCHAR(200) NOT NULL,
    description      TEXT NOT NULL,
    requirements     TEXT NULL,
    employment_type  ENUM('full_time','part_time','kontrak','magang','freelance') NOT NULL,
    work_mode        ENUM('onsite','remote','hybrid') NOT NULL DEFAULT 'onsite',
    city             VARCHAR(100) NULL,
    province         VARCHAR(100) NULL,
    salary_min       BIGINT UNSIGNED NULL,
    salary_max       BIGINT UNSIGNED NULL,
    show_salary      BOOLEAN NOT NULL DEFAULT TRUE,
    min_gpa          DECIMAL(3,2) NULL,
    all_study_programs BOOLEAN NOT NULL DEFAULT FALSE,
    quota            SMALLINT UNSIGNED NULL,
    deadline         DATE NOT NULL,
    status           ENUM('draft','published','closed') NOT NULL DEFAULT 'draft',
    closed_reason    ENUM('manual','deadline','quota','company_suspended') NULL,
    published_at     TIMESTAMP NULL,
    closed_at        TIMESTAMP NULL,
    created_at       TIMESTAMP NULL,
    updated_at       TIMESTAMP NULL,
    deleted_at       TIMESTAMP NULL,
    INDEX idx_job_status_deadline (status, deadline),
    FULLTEXT INDEX ft_job_search (title, description),
    FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE job_posting_study_programs (
    job_posting_id    BIGINT UNSIGNED NOT NULL,
    study_program_id  BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (job_posting_id, study_program_id),
    FOREIGN KEY (job_posting_id) REFERENCES job_postings(id) ON DELETE CASCADE,
    FOREIGN KEY (study_program_id) REFERENCES study_programs(id) ON DELETE CASCADE
);

CREATE TABLE job_posting_skills (
    job_posting_id  BIGINT UNSIGNED NOT NULL,
    skill_id        BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (job_posting_id, skill_id),
    FOREIGN KEY (job_posting_id) REFERENCES job_postings(id) ON DELETE CASCADE,
    FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
);

CREATE TABLE job_invitations (
    id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    job_posting_id  BIGINT UNSIGNED NOT NULL,
    alumni_id       BIGINT UNSIGNED NOT NULL,
    invited_by      BIGINT UNSIGNED NOT NULL,
    message         TEXT NULL,
    status          ENUM('sent','accepted','declined','expired') NOT NULL DEFAULT 'sent',
    responded_at    TIMESTAMP NULL,
    created_at      TIMESTAMP NULL,
    UNIQUE KEY uq_invitation (job_posting_id, alumni_id),
    FOREIGN KEY (job_posting_id) REFERENCES job_postings(id) ON DELETE CASCADE,
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
    FOREIGN KEY (invited_by) REFERENCES users(id)
);

CREATE TABLE job_applications (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    job_posting_id      BIGINT UNSIGNED NOT NULL,
    alumni_id           BIGINT UNSIGNED NOT NULL,
    job_invitation_id   BIGINT UNSIGNED NULL,
    cv_document_id      BIGINT UNSIGNED NULL,                -- snapshot dokumen saat melamar
    cover_letter        TEXT NULL,
    status              ENUM('applied','reviewed','interview','hired','rejected','withdrawn') NOT NULL DEFAULT 'applied',
    meets_requirements  BOOLEAN NOT NULL DEFAULT TRUE,       -- prodi & IPK cocok saat melamar
    rejection_reason    VARCHAR(500) NULL,                   -- terlihat alumni
    internal_notes      TEXT NULL,                           -- hanya perusahaan
    status_changed_at   TIMESTAMP NULL,
    created_at          TIMESTAMP NULL,
    updated_at          TIMESTAMP NULL,
    UNIQUE KEY uq_application (job_posting_id, alumni_id),
    INDEX idx_application_status (job_posting_id, status),
    FOREIGN KEY (job_posting_id) REFERENCES job_postings(id) ON DELETE CASCADE,
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
    FOREIGN KEY (job_invitation_id) REFERENCES job_invitations(id) ON DELETE SET NULL,
    FOREIGN KEY (cv_document_id) REFERENCES alumni_documents(id)
);

CREATE TABLE application_status_histories (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    job_application_id  BIGINT UNSIGNED NOT NULL,
    from_status         VARCHAR(20) NULL,
    to_status           VARCHAR(20) NOT NULL,
    changed_by          BIGINT UNSIGNED NULL,
    note                VARCHAR(500) NULL,
    created_at          TIMESTAMP NULL,
    FOREIGN KEY (job_application_id) REFERENCES job_applications(id) ON DELETE CASCADE,
    FOREIGN KEY (changed_by) REFERENCES users(id)
);

CREATE TABLE interview_schedules (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    job_application_id  BIGINT UNSIGNED NOT NULL,
    scheduled_at        DATETIME NOT NULL,
    duration_minutes    SMALLINT UNSIGNED NOT NULL DEFAULT 60,
    mode                ENUM('online','offline') NOT NULL,
    location            VARCHAR(255) NULL,                   -- alamat atau tautan meeting
    notes               TEXT NULL,
    status              ENUM('proposed','confirmed','reschedule_requested','cancelled','done') NOT NULL DEFAULT 'proposed',
    alumni_response_note VARCHAR(500) NULL,
    created_by          BIGINT UNSIGNED NOT NULL,
    created_at          TIMESTAMP NULL,
    updated_at          TIMESTAMP NULL,
    FOREIGN KEY (job_application_id) REFERENCES job_applications(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id)
);

-- FK tertunda dari career_entries
ALTER TABLE career_entries
    ADD FOREIGN KEY (tracer_response_id) REFERENCES tracer_responses(id) ON DELETE SET NULL,
    ADD FOREIGN KEY (job_application_id) REFERENCES job_applications(id) ON DELETE SET NULL;

-- ---------------------------------------------------------------------
-- 9. Chat
-- ---------------------------------------------------------------------

CREATE TABLE conversations (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    company_id          BIGINT UNSIGNED NOT NULL,
    alumni_id           BIGINT UNSIGNED NOT NULL,
    job_application_id  BIGINT UNSIGNED NULL,
    opened_reason       ENUM('interview','invitation') NOT NULL,
    read_only_at        TIMESTAMP NULL,                      -- 30 hari setelah lamaran final
    last_message_at     TIMESTAMP NULL,
    created_at          TIMESTAMP NULL,
    updated_at          TIMESTAMP NULL,
    UNIQUE KEY uq_conversation_application (job_application_id),
    INDEX idx_conversation_parties (company_id, alumni_id),
    FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
    FOREIGN KEY (alumni_id) REFERENCES alumni(id) ON DELETE CASCADE,
    FOREIGN KEY (job_application_id) REFERENCES job_applications(id) ON DELETE SET NULL
);

CREATE TABLE conversation_messages (
    id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    conversation_id  BIGINT UNSIGNED NOT NULL,
    sender_user_id   BIGINT UNSIGNED NOT NULL,
    body             TEXT NULL,
    attachment_path  VARCHAR(255) NULL,
    read_at          TIMESTAMP NULL,
    created_at       TIMESTAMP NULL,
    INDEX idx_messages_conversation (conversation_id, created_at),
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_user_id) REFERENCES users(id)
);

CREATE TABLE message_reports (
    id                       BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    conversation_message_id  BIGINT UNSIGNED NOT NULL,
    reported_by              BIGINT UNSIGNED NOT NULL,
    reason                   VARCHAR(500) NOT NULL,
    status                   ENUM('open','reviewed','actioned') NOT NULL DEFAULT 'open',
    reviewed_by              BIGINT UNSIGNED NULL,
    created_at               TIMESTAMP NULL,
    updated_at               TIMESTAMP NULL,
    FOREIGN KEY (conversation_message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE,
    FOREIGN KEY (reported_by) REFERENCES users(id),
    FOREIGN KEY (reviewed_by) REFERENCES users(id)
);

CREATE TABLE notifications (                               -- notifikasi in-app
    id          CHAR(36) PRIMARY KEY,                        -- UUID
    user_id     BIGINT UNSIGNED NOT NULL,
    type        VARCHAR(100) NOT NULL,                       -- 'application.status_changed', 'tracer.completed'
    title       VARCHAR(200) NOT NULL,
    body        VARCHAR(500) NULL,
    data        JSON NULL,                                   -- {applicationId, url, ...}
    read_at     TIMESTAMP NULL,
    created_at  TIMESTAMP NULL,
    INDEX idx_notifications_user (user_id, read_at, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- 10. Ekspor, pengaturan & audit
-- ---------------------------------------------------------------------

CREATE TABLE kemdikti_export_mappings (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    template_version  VARCHAR(20) NOT NULL,                  -- mis. '2026.1'
    column_order      SMALLINT UNSIGNED NOT NULL,
    column_header     VARCHAR(100) NOT NULL,                 -- persis seperti template resmi
    source_type       ENUM('alumni_field','question_code','iku_field','constant','formula') NOT NULL,
    source_key        VARCHAR(100) NULL,                     -- 'nim', 'f8', 'waiting_months'
    value_map         JSON NULL,                             -- konversi nilai internal → kode Kemdikti
    is_required       BOOLEAN NOT NULL DEFAULT FALSE,
    is_active_version BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE KEY uq_mapping (template_version, column_order)
);

CREATE TABLE export_jobs (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    requested_by      BIGINT UNSIGNED NOT NULL,
    type              ENUM('kemdikti','statistik','alumni','pelamar') NOT NULL,
    template_version  VARCHAR(20) NULL,
    filters           JSON NULL,                             -- periode, prodi, tahun lulus
    format            ENUM('xlsx','csv') NOT NULL DEFAULT 'xlsx',
    status            ENUM('queued','processing','completed','failed') NOT NULL DEFAULT 'queued',
    row_count         INT UNSIGNED NULL,
    warning_count     INT UNSIGNED NULL,
    file_path         VARCHAR(255) NULL,
    expires_at        TIMESTAMP NULL,
    error_message     TEXT NULL,
    created_at        TIMESTAMP NULL,
    updated_at        TIMESTAMP NULL,
    FOREIGN KEY (requested_by) REFERENCES users(id)
);

CREATE TABLE settings (
    `key`       VARCHAR(100) PRIMARY KEY,                    -- 'iku.waiting_months_max', 'iku.ump_multiplier'
    `value`     JSON NOT NULL,
    updated_by  BIGINT UNSIGNED NULL,
    updated_at  TIMESTAMP NULL,
    FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE TABLE audit_logs (
    id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id       BIGINT UNSIGNED NULL,
    action        VARCHAR(100) NOT NULL,                     -- 'alumni.import', 'company.approve'
    subject_type  VARCHAR(100) NULL,
    subject_id    BIGINT UNSIGNED NULL,
    old_values    JSON NULL,
    new_values    JSON NULL,
    ip_address    VARCHAR(45) NULL,
    user_agent    VARCHAR(255) NULL,
    created_at    TIMESTAMP NULL,
    INDEX idx_audit_subject (subject_type, subject_id),
    INDEX idx_audit_user_time (user_id, created_at),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);
