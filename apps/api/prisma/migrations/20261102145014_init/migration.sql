-- CreateTable
CREATE TABLE `users` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `username` VARCHAR(50) NULL,
    `email` VARCHAR(150) NULL,
    `phone` VARCHAR(20) NULL,
    `password` VARCHAR(255) NULL,
    `role` ENUM('super_admin', 'admin_tracer', 'alumni', 'employer') NOT NULL,
    `status` ENUM('pending_activation', 'active', 'suspended') NOT NULL DEFAULT 'pending_activation',
    `must_change_password` BOOLEAN NOT NULL DEFAULT false,
    `email_verified_at` TIMESTAMP(0) NULL,
    `phone_verified_at` TIMESTAMP(0) NULL,
    `two_factor_secret` TEXT NULL,
    `failed_login_count` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `locked_until` TIMESTAMP(0) NULL,
    `last_login_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `users_username_key`(`username`),
    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `idx_users_role_status`(`role`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculties` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `faculties_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `study_programs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `faculty_id` BIGINT UNSIGNED NOT NULL,
    `pddikti_code` VARCHAR(20) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `level` ENUM('D3', 'D4', 'S1', 'S2', 'S3', 'Profesi') NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `study_programs_pddikti_code_key`(`pddikti_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admin_scopes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `scope_level` ENUM('universitas', 'fakultas', 'prodi') NOT NULL,
    `faculty_id` BIGINT UNSIGNED NULL,
    `study_program_id` BIGINT UNSIGNED NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `refresh_tokens` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `family_id` CHAR(36) NOT NULL,
    `expires_at` TIMESTAMP(0) NOT NULL,
    `revoked_at` TIMESTAMP(0) NULL,
    `replaced_by` BIGINT UNSIGNED NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `refresh_tokens_token_hash_key`(`token_hash`),
    INDEX `idx_refresh_user`(`user_id`, `revoked_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `expires_at` TIMESTAMP(0) NOT NULL,
    `used_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `password_reset_tokens_token_hash_key`(`token_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `account_activations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `expires_at` TIMESTAMP(0) NOT NULL,
    `used_at` TIMESTAMP(0) NULL,
    `revoked_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `account_activations_token_hash_key`(`token_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `otp_codes` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `channel` ENUM('email', 'whatsapp') NOT NULL,
    `target` VARCHAR(150) NOT NULL,
    `code_hash` VARCHAR(255) NOT NULL,
    `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `expires_at` TIMESTAMP(0) NOT NULL,
    `verified_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `consents` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `type` VARCHAR(50) NOT NULL,
    `text_version` VARCHAR(20) NOT NULL,
    `agreed_at` TIMESTAMP(0) NOT NULL,
    `ip_address` VARCHAR(45) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `import_batches` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `uploaded_by` BIGINT UNSIGNED NOT NULL,
    `source` ENUM('file', 'pddikti') NOT NULL DEFAULT 'file',
    `file_path` VARCHAR(255) NULL,
    `status` ENUM('validating', 'preview', 'importing', 'completed', 'failed', 'cancelled') NOT NULL DEFAULT 'validating',
    `total_rows` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `new_rows` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `updated_rows` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `failed_rows` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `error_report_path` VARCHAR(255) NULL,
    `preview_payload` JSON NULL,
    `completed_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `alumni` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NULL,
    `study_program_id` BIGINT UNSIGNED NOT NULL,
    `nim` VARCHAR(30) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `email` VARCHAR(150) NULL,
    `phone` VARCHAR(20) NULL,
    `gender` ENUM('L', 'P') NULL,
    `entry_year` YEAR NULL,
    `graduation_date` DATE NOT NULL,
    `graduation_year` YEAR NOT NULL,
    `gpa` DECIMAL(3, 2) NULL,
    `pddikti_id` VARCHAR(64) NULL,
    `contact_missing` BOOLEAN NOT NULL DEFAULT false,
    `headline` VARCHAR(200) NULL,
    `summary` TEXT NULL,
    `province` VARCHAR(100) NULL,
    `city` VARCHAR(100) NULL,
    `open_to_work` BOOLEAN NOT NULL DEFAULT false,
    `talent_visible` BOOLEAN NOT NULL DEFAULT false,
    `profile_completeness` TINYINT UNSIGNED NOT NULL DEFAULT 0,
    `import_batch_id` BIGINT UNSIGNED NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `alumni_user_id_key`(`user_id`),
    INDEX `idx_alumni_prodi_year`(`study_program_id`, `graduation_year`),
    UNIQUE INDEX `uq_alumni_nim_prodi`(`nim`, `study_program_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `skills` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `skills_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `alumni_skills` (
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `skill_id` BIGINT UNSIGNED NOT NULL,
    `level` ENUM('dasar', 'menengah', 'mahir') NULL,

    PRIMARY KEY (`alumni_id`, `skill_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `alumni_certifications` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `issuer` VARCHAR(200) NULL,
    `issued_at` DATE NULL,
    `expires_at` DATE NULL,
    `credential_url` VARCHAR(255) NULL,
    `file_path` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `alumni_documents` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('cv', 'portfolio', 'transcript', 'other') NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `file_path` VARCHAR(255) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `size_bytes` INTEGER UNSIGNED NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `salary_ranges` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(100) NOT NULL,
    `min_amount` BIGINT UNSIGNED NOT NULL,
    `max_amount` BIGINT UNSIGNED NULL,
    `kemdikti_code` VARCHAR(20) NULL,
    `sort_order` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `regional_minimum_wages` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `province` VARCHAR(100) NOT NULL,
    `year` YEAR NOT NULL,
    `amount` BIGINT UNSIGNED NOT NULL,

    UNIQUE INDEX `uq_ump`(`province`, `year`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `career_entries` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `activity_type` ENUM('bekerja', 'wiraswasta', 'studi_lanjut', 'mencari_kerja') NOT NULL,
    `employment_type` ENUM('full_time', 'part_time', 'kontrak', 'magang', 'freelance') NULL,
    `organization_name` VARCHAR(200) NULL,
    `position` VARCHAR(150) NULL,
    `organization_level` ENUM('lokal', 'nasional', 'multinasional') NULL,
    `salary_range_id` BIGINT UNSIGNED NULL,
    `salary_amount` BIGINT UNSIGNED NULL,
    `field_relevance` ENUM('tinggi', 'sedang', 'rendah') NULL,
    `province` VARCHAR(100) NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NULL,
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `source` ENUM('manual', 'questionnaire', 'hired') NOT NULL DEFAULT 'manual',
    `tracer_response_id` BIGINT UNSIGNED NULL,
    `job_application_id` BIGINT UNSIGNED NULL,
    `current_marker` BIGINT UNSIGNED NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `uq_career_one_current`(`current_marker`),
    INDEX `idx_career_alumni_start`(`alumni_id`, `start_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `alumni_iku_snapshots` (
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `current_activity` ENUM('bekerja', 'wiraswasta', 'studi_lanjut', 'mencari_kerja', 'belum_diketahui') NOT NULL,
    `first_job_start_date` DATE NULL,
    `waiting_months` SMALLINT NULL,
    `field_relevance` ENUM('tinggi', 'sedang', 'rendah') NULL,
    `salary_range_id` BIGINT UNSIGNED NULL,
    `meets_salary_threshold` BOOLEAN NULL,
    `counts_for_iku1` BOOLEAN NOT NULL DEFAULT false,
    `calculated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`alumni_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `questionnaires` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(200) NOT NULL,
    `type` ENUM('kemdikti', 'internal') NOT NULL,
    `version` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    `parent_id` BIGINT UNSIGNED NULL,
    `is_locked` BOOLEAN NOT NULL DEFAULT false,
    `created_by` BIGINT UNSIGNED NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `questionnaire_sections` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `questionnaire_id` BIGINT UNSIGNED NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NULL,
    `sort_order` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `questions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `questionnaire_id` BIGINT UNSIGNED NOT NULL,
    `section_id` BIGINT UNSIGNED NOT NULL,
    `code` VARCHAR(30) NULL,
    `type` ENUM('short_text', 'long_text', 'number', 'date', 'single_choice', 'multiple_choice', 'scale', 'dropdown') NOT NULL,
    `text` TEXT NOT NULL,
    `help_text` TEXT NULL,
    `is_required` BOOLEAN NOT NULL DEFAULT true,
    `validation` JSON NULL,
    `maps_to` VARCHAR(50) NULL,
    `sort_order` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    UNIQUE INDEX `uq_question_code`(`questionnaire_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `question_options` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `question_id` BIGINT UNSIGNED NOT NULL,
    `label` VARCHAR(255) NOT NULL,
    `value` VARCHAR(50) NOT NULL,
    `sort_order` SMALLINT UNSIGNED NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `question_conditions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `question_id` BIGINT UNSIGNED NOT NULL,
    `depends_on_question_id` BIGINT UNSIGNED NOT NULL,
    `operator` ENUM('equals', 'not_equals', 'in', 'not_in', 'answered') NOT NULL,
    `value` JSON NULL,
    `group_no` TINYINT UNSIGNED NOT NULL DEFAULT 1,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tracer_periods` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `questionnaire_id` BIGINT UNSIGNED NOT NULL,
    `graduation_year_from` YEAR NOT NULL,
    `graduation_year_to` YEAR NOT NULL,
    `starts_at` DATETIME(0) NOT NULL,
    `ends_at` DATETIME(0) NOT NULL,
    `is_mandatory` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('draft', 'active', 'closed') NOT NULL DEFAULT 'draft',
    `auto_reminder_days` JSON NULL,
    `created_by` BIGINT UNSIGNED NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tracer_period_study_programs` (
    `tracer_period_id` BIGINT UNSIGNED NOT NULL,
    `study_program_id` BIGINT UNSIGNED NOT NULL,

    PRIMARY KEY (`tracer_period_id`, `study_program_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tracer_responses` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `tracer_period_id` BIGINT UNSIGNED NOT NULL,
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('belum_mengisi', 'sedang_mengisi', 'selesai') NOT NULL DEFAULT 'belum_mengisi',
    `started_at` TIMESTAMP(0) NULL,
    `last_saved_at` TIMESTAMP(0) NULL,
    `submitted_at` TIMESTAMP(0) NULL,
    `reopened_at` TIMESTAMP(0) NULL,
    `reopened_by` BIGINT UNSIGNED NULL,
    `reopen_reason` VARCHAR(255) NULL,
    `last_reminded_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    INDEX `idx_response_status`(`tracer_period_id`, `status`),
    UNIQUE INDEX `uq_response`(`tracer_period_id`, `alumni_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tracer_answers` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `tracer_response_id` BIGINT UNSIGNED NOT NULL,
    `question_id` BIGINT UNSIGNED NOT NULL,
    `value_text` TEXT NULL,
    `value_number` DECIMAL(15, 2) NULL,
    `value_date` DATE NULL,
    `value_options` JSON NULL,
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `uq_answer`(`tracer_response_id`, `question_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `message_templates` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(50) NOT NULL,
    `channel` ENUM('email', 'whatsapp') NOT NULL,
    `subject` VARCHAR(200) NULL,
    `body` TEXT NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `uq_template`(`code`, `channel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reminder_campaigns` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `tracer_period_id` BIGINT UNSIGNED NOT NULL,
    `sent_by` BIGINT UNSIGNED NULL,
    `channels` JSON NOT NULL,
    `target_statuses` JSON NOT NULL,
    `filters` JSON NULL,
    `target_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `queued_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `skipped_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `failed_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `outbound_messages` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NULL,
    `channel` ENUM('email', 'whatsapp') NOT NULL,
    `purpose` ENUM('activation', 'password_reset', 'otp', 'tracer_reminder', 'notification', 'other') NOT NULL,
    `recipient` VARCHAR(150) NOT NULL,
    `template_id` BIGINT UNSIGNED NULL,
    `reminder_campaign_id` BIGINT UNSIGNED NULL,
    `status` ENUM('queued', 'sent', 'delivered', 'failed', 'skipped') NOT NULL DEFAULT 'queued',
    `provider_message_id` VARCHAR(100) NULL,
    `error_message` VARCHAR(500) NULL,
    `sent_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    INDEX `idx_outbound_user_channel`(`user_id`, `channel`, `purpose`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `companies` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(200) NOT NULL,
    `industry` VARCHAR(100) NULL,
    `nib` VARCHAR(30) NULL,
    `npwp` VARCHAR(30) NULL,
    `address` TEXT NULL,
    `city` VARCHAR(100) NULL,
    `province` VARCHAR(100) NULL,
    `website` VARCHAR(200) NULL,
    `logo_path` VARCHAR(255) NULL,
    `description` TEXT NULL,
    `status` ENUM('draft', 'pending', 'approved', 'rejected', 'suspended') NOT NULL DEFAULT 'draft',
    `rejection_reason` VARCHAR(500) NULL,
    `verified_by` BIGINT UNSIGNED NULL,
    `verified_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `companies_nib_key`(`nib`),
    INDEX `idx_company_status`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_users` (
    `company_id` BIGINT UNSIGNED NOT NULL,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `role` ENUM('owner', 'recruiter') NOT NULL DEFAULT 'recruiter',
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `company_users_user_id_key`(`user_id`),
    PRIMARY KEY (`company_id`, `user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_documents` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('nib', 'akta', 'npwp', 'siup', 'other') NOT NULL,
    `file_path` VARCHAR(255) NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_verification_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` BIGINT UNSIGNED NOT NULL,
    `from_status` VARCHAR(20) NULL,
    `to_status` VARCHAR(20) NOT NULL,
    `reason` VARCHAR(500) NULL,
    `actor_id` BIGINT UNSIGNED NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_postings` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` BIGINT UNSIGNED NOT NULL,
    `created_by` BIGINT UNSIGNED NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NOT NULL,
    `requirements` TEXT NULL,
    `employment_type` ENUM('full_time', 'part_time', 'kontrak', 'magang', 'freelance') NOT NULL,
    `work_mode` ENUM('onsite', 'remote', 'hybrid') NOT NULL DEFAULT 'onsite',
    `city` VARCHAR(100) NULL,
    `province` VARCHAR(100) NULL,
    `salary_min` BIGINT UNSIGNED NULL,
    `salary_max` BIGINT UNSIGNED NULL,
    `show_salary` BOOLEAN NOT NULL DEFAULT true,
    `min_gpa` DECIMAL(3, 2) NULL,
    `all_study_programs` BOOLEAN NOT NULL DEFAULT false,
    `quota` SMALLINT UNSIGNED NULL,
    `deadline` DATE NOT NULL,
    `status` ENUM('draft', 'published', 'closed') NOT NULL DEFAULT 'draft',
    `closed_reason` ENUM('manual', 'deadline', 'quota', 'company_suspended') NULL,
    `published_at` TIMESTAMP(0) NULL,
    `closed_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    INDEX `idx_job_status_deadline`(`status`, `deadline`),
    FULLTEXT INDEX `ft_job_search`(`title`, `description`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_posting_study_programs` (
    `job_posting_id` BIGINT UNSIGNED NOT NULL,
    `study_program_id` BIGINT UNSIGNED NOT NULL,

    PRIMARY KEY (`job_posting_id`, `study_program_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_posting_skills` (
    `job_posting_id` BIGINT UNSIGNED NOT NULL,
    `skill_id` BIGINT UNSIGNED NOT NULL,

    PRIMARY KEY (`job_posting_id`, `skill_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_invitations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `job_posting_id` BIGINT UNSIGNED NOT NULL,
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `invited_by` BIGINT UNSIGNED NOT NULL,
    `message` TEXT NULL,
    `status` ENUM('sent', 'accepted', 'declined', 'expired') NOT NULL DEFAULT 'sent',
    `responded_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `uq_invitation`(`job_posting_id`, `alumni_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_applications` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `job_posting_id` BIGINT UNSIGNED NOT NULL,
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `job_invitation_id` BIGINT UNSIGNED NULL,
    `cv_document_id` BIGINT UNSIGNED NULL,
    `cover_letter` TEXT NULL,
    `status` ENUM('applied', 'reviewed', 'interview', 'hired', 'rejected', 'withdrawn') NOT NULL DEFAULT 'applied',
    `meets_requirements` BOOLEAN NOT NULL DEFAULT true,
    `rejection_reason` VARCHAR(500) NULL,
    `internal_notes` TEXT NULL,
    `status_changed_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    INDEX `idx_application_status`(`job_posting_id`, `status`),
    UNIQUE INDEX `uq_application`(`job_posting_id`, `alumni_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `application_status_histories` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `job_application_id` BIGINT UNSIGNED NOT NULL,
    `from_status` VARCHAR(20) NULL,
    `to_status` VARCHAR(20) NOT NULL,
    `changed_by` BIGINT UNSIGNED NULL,
    `note` VARCHAR(500) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `interview_schedules` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `job_application_id` BIGINT UNSIGNED NOT NULL,
    `scheduled_at` DATETIME(0) NOT NULL,
    `duration_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 60,
    `mode` ENUM('online', 'offline') NOT NULL,
    `location` VARCHAR(255) NULL,
    `notes` TEXT NULL,
    `status` ENUM('proposed', 'confirmed', 'reschedule_requested', 'cancelled', 'done') NOT NULL DEFAULT 'proposed',
    `alumni_response_note` VARCHAR(500) NULL,
    `created_by` BIGINT UNSIGNED NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `conversations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` BIGINT UNSIGNED NOT NULL,
    `alumni_id` BIGINT UNSIGNED NOT NULL,
    `job_application_id` BIGINT UNSIGNED NULL,
    `opened_reason` ENUM('interview', 'invitation') NOT NULL,
    `read_only_at` TIMESTAMP(0) NULL,
    `last_message_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `uq_conversation_application`(`job_application_id`),
    INDEX `idx_conversation_parties`(`company_id`, `alumni_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `conversation_messages` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `conversation_id` BIGINT UNSIGNED NOT NULL,
    `sender_user_id` BIGINT UNSIGNED NOT NULL,
    `body` TEXT NULL,
    `attachment_path` VARCHAR(255) NULL,
    `read_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_messages_conversation`(`conversation_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `message_reports` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `conversation_message_id` BIGINT UNSIGNED NOT NULL,
    `reported_by` BIGINT UNSIGNED NOT NULL,
    `reason` VARCHAR(500) NOT NULL,
    `status` ENUM('open', 'reviewed', 'actioned') NOT NULL DEFAULT 'open',
    `reviewed_by` BIGINT UNSIGNED NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(36) NOT NULL,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `type` VARCHAR(100) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `body` VARCHAR(500) NULL,
    `data` JSON NULL,
    `read_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_notifications_user`(`user_id`, `read_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `api_integrations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(50) NOT NULL,
    `base_url` VARCHAR(255) NOT NULL,
    `credentials` TEXT NULL,
    `schedule_cron` VARCHAR(50) NULL,
    `status` ENUM('ok', 'error', 'disabled') NOT NULL DEFAULT 'disabled',
    `last_sync_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `api_integrations_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sync_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `api_integration_id` BIGINT UNSIGNED NOT NULL,
    `import_batch_id` BIGINT UNSIGNED NULL,
    `status` ENUM('running', 'success', 'failed') NOT NULL,
    `message` TEXT NULL,
    `started_at` TIMESTAMP(0) NOT NULL,
    `finished_at` TIMESTAMP(0) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `kemdikti_export_mappings` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `template_version` VARCHAR(20) NOT NULL,
    `column_order` SMALLINT UNSIGNED NOT NULL,
    `column_header` VARCHAR(100) NOT NULL,
    `source_type` ENUM('alumni_field', 'question_code', 'iku_field', 'constant', 'formula') NOT NULL,
    `source_key` VARCHAR(100) NULL,
    `value_map` JSON NULL,
    `is_required` BOOLEAN NOT NULL DEFAULT false,
    `is_active_version` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `uq_mapping`(`template_version`, `column_order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `export_jobs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `requested_by` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('kemdikti', 'statistik', 'alumni', 'pelamar') NOT NULL,
    `template_version` VARCHAR(20) NULL,
    `filters` JSON NULL,
    `format` ENUM('xlsx', 'csv') NOT NULL DEFAULT 'xlsx',
    `status` ENUM('queued', 'processing', 'completed', 'failed') NOT NULL DEFAULT 'queued',
    `row_count` INTEGER UNSIGNED NULL,
    `warning_count` INTEGER UNSIGNED NULL,
    `file_path` VARCHAR(255) NULL,
    `expires_at` TIMESTAMP(0) NULL,
    `error_message` TEXT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `settings` (
    `key` VARCHAR(100) NOT NULL,
    `value` JSON NOT NULL,
    `updated_by` BIGINT UNSIGNED NULL,
    `updated_at` TIMESTAMP(0) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NULL,
    `action` VARCHAR(100) NOT NULL,
    `subject_type` VARCHAR(100) NULL,
    `subject_id` BIGINT UNSIGNED NULL,
    `old_values` JSON NULL,
    `new_values` JSON NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `idx_audit_subject`(`subject_type`, `subject_id`),
    INDEX `idx_audit_user_time`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `study_programs` ADD CONSTRAINT `study_programs_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculties`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_scopes` ADD CONSTRAINT `admin_scopes_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_scopes` ADD CONSTRAINT `admin_scopes_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculties`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_scopes` ADD CONSTRAINT `admin_scopes_study_program_id_fkey` FOREIGN KEY (`study_program_id`) REFERENCES `study_programs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `refresh_tokens` ADD CONSTRAINT `refresh_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `account_activations` ADD CONSTRAINT `account_activations_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `otp_codes` ADD CONSTRAINT `otp_codes_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `consents` ADD CONSTRAINT `consents_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_batches` ADD CONSTRAINT `import_batches_uploaded_by_fkey` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni` ADD CONSTRAINT `alumni_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni` ADD CONSTRAINT `alumni_study_program_id_fkey` FOREIGN KEY (`study_program_id`) REFERENCES `study_programs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni` ADD CONSTRAINT `alumni_import_batch_id_fkey` FOREIGN KEY (`import_batch_id`) REFERENCES `import_batches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni_skills` ADD CONSTRAINT `alumni_skills_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni_skills` ADD CONSTRAINT `alumni_skills_skill_id_fkey` FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni_certifications` ADD CONSTRAINT `alumni_certifications_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni_documents` ADD CONSTRAINT `alumni_documents_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `career_entries` ADD CONSTRAINT `career_entries_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `career_entries` ADD CONSTRAINT `career_entries_salary_range_id_fkey` FOREIGN KEY (`salary_range_id`) REFERENCES `salary_ranges`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `career_entries` ADD CONSTRAINT `career_entries_tracer_response_id_fkey` FOREIGN KEY (`tracer_response_id`) REFERENCES `tracer_responses`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `career_entries` ADD CONSTRAINT `career_entries_job_application_id_fkey` FOREIGN KEY (`job_application_id`) REFERENCES `job_applications`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni_iku_snapshots` ADD CONSTRAINT `alumni_iku_snapshots_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alumni_iku_snapshots` ADD CONSTRAINT `alumni_iku_snapshots_salary_range_id_fkey` FOREIGN KEY (`salary_range_id`) REFERENCES `salary_ranges`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questionnaires` ADD CONSTRAINT `questionnaires_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `questionnaires`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questionnaires` ADD CONSTRAINT `questionnaires_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questionnaire_sections` ADD CONSTRAINT `questionnaire_sections_questionnaire_id_fkey` FOREIGN KEY (`questionnaire_id`) REFERENCES `questionnaires`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questions` ADD CONSTRAINT `questions_questionnaire_id_fkey` FOREIGN KEY (`questionnaire_id`) REFERENCES `questionnaires`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questions` ADD CONSTRAINT `questions_section_id_fkey` FOREIGN KEY (`section_id`) REFERENCES `questionnaire_sections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_options` ADD CONSTRAINT `question_options_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_conditions` ADD CONSTRAINT `question_conditions_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_conditions` ADD CONSTRAINT `question_conditions_depends_on_question_id_fkey` FOREIGN KEY (`depends_on_question_id`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_periods` ADD CONSTRAINT `tracer_periods_questionnaire_id_fkey` FOREIGN KEY (`questionnaire_id`) REFERENCES `questionnaires`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_periods` ADD CONSTRAINT `tracer_periods_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_period_study_programs` ADD CONSTRAINT `tracer_period_study_programs_tracer_period_id_fkey` FOREIGN KEY (`tracer_period_id`) REFERENCES `tracer_periods`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_period_study_programs` ADD CONSTRAINT `tracer_period_study_programs_study_program_id_fkey` FOREIGN KEY (`study_program_id`) REFERENCES `study_programs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_responses` ADD CONSTRAINT `tracer_responses_tracer_period_id_fkey` FOREIGN KEY (`tracer_period_id`) REFERENCES `tracer_periods`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_responses` ADD CONSTRAINT `tracer_responses_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_responses` ADD CONSTRAINT `tracer_responses_reopened_by_fkey` FOREIGN KEY (`reopened_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_answers` ADD CONSTRAINT `tracer_answers_tracer_response_id_fkey` FOREIGN KEY (`tracer_response_id`) REFERENCES `tracer_responses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tracer_answers` ADD CONSTRAINT `tracer_answers_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reminder_campaigns` ADD CONSTRAINT `reminder_campaigns_tracer_period_id_fkey` FOREIGN KEY (`tracer_period_id`) REFERENCES `tracer_periods`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reminder_campaigns` ADD CONSTRAINT `reminder_campaigns_sent_by_fkey` FOREIGN KEY (`sent_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `outbound_messages` ADD CONSTRAINT `outbound_messages_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `outbound_messages` ADD CONSTRAINT `outbound_messages_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `message_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `outbound_messages` ADD CONSTRAINT `outbound_messages_reminder_campaign_id_fkey` FOREIGN KEY (`reminder_campaign_id`) REFERENCES `reminder_campaigns`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_verified_by_fkey` FOREIGN KEY (`verified_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_users` ADD CONSTRAINT `company_users_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_users` ADD CONSTRAINT `company_users_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_documents` ADD CONSTRAINT `company_documents_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_verification_logs` ADD CONSTRAINT `company_verification_logs_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_verification_logs` ADD CONSTRAINT `company_verification_logs_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_postings` ADD CONSTRAINT `job_postings_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_postings` ADD CONSTRAINT `job_postings_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_posting_study_programs` ADD CONSTRAINT `job_posting_study_programs_job_posting_id_fkey` FOREIGN KEY (`job_posting_id`) REFERENCES `job_postings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_posting_study_programs` ADD CONSTRAINT `job_posting_study_programs_study_program_id_fkey` FOREIGN KEY (`study_program_id`) REFERENCES `study_programs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_posting_skills` ADD CONSTRAINT `job_posting_skills_job_posting_id_fkey` FOREIGN KEY (`job_posting_id`) REFERENCES `job_postings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_posting_skills` ADD CONSTRAINT `job_posting_skills_skill_id_fkey` FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_invitations` ADD CONSTRAINT `job_invitations_job_posting_id_fkey` FOREIGN KEY (`job_posting_id`) REFERENCES `job_postings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_invitations` ADD CONSTRAINT `job_invitations_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_invitations` ADD CONSTRAINT `job_invitations_invited_by_fkey` FOREIGN KEY (`invited_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_applications` ADD CONSTRAINT `job_applications_job_posting_id_fkey` FOREIGN KEY (`job_posting_id`) REFERENCES `job_postings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_applications` ADD CONSTRAINT `job_applications_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_applications` ADD CONSTRAINT `job_applications_job_invitation_id_fkey` FOREIGN KEY (`job_invitation_id`) REFERENCES `job_invitations`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_applications` ADD CONSTRAINT `job_applications_cv_document_id_fkey` FOREIGN KEY (`cv_document_id`) REFERENCES `alumni_documents`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `application_status_histories` ADD CONSTRAINT `application_status_histories_job_application_id_fkey` FOREIGN KEY (`job_application_id`) REFERENCES `job_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `application_status_histories` ADD CONSTRAINT `application_status_histories_changed_by_fkey` FOREIGN KEY (`changed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `interview_schedules` ADD CONSTRAINT `interview_schedules_job_application_id_fkey` FOREIGN KEY (`job_application_id`) REFERENCES `job_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `interview_schedules` ADD CONSTRAINT `interview_schedules_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `conversations` ADD CONSTRAINT `conversations_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `conversations` ADD CONSTRAINT `conversations_alumni_id_fkey` FOREIGN KEY (`alumni_id`) REFERENCES `alumni`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `conversations` ADD CONSTRAINT `conversations_job_application_id_fkey` FOREIGN KEY (`job_application_id`) REFERENCES `job_applications`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `conversation_messages` ADD CONSTRAINT `conversation_messages_conversation_id_fkey` FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `conversation_messages` ADD CONSTRAINT `conversation_messages_sender_user_id_fkey` FOREIGN KEY (`sender_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `message_reports` ADD CONSTRAINT `message_reports_conversation_message_id_fkey` FOREIGN KEY (`conversation_message_id`) REFERENCES `conversation_messages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `message_reports` ADD CONSTRAINT `message_reports_reported_by_fkey` FOREIGN KEY (`reported_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `message_reports` ADD CONSTRAINT `message_reports_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sync_logs` ADD CONSTRAINT `sync_logs_api_integration_id_fkey` FOREIGN KEY (`api_integration_id`) REFERENCES `api_integrations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sync_logs` ADD CONSTRAINT `sync_logs_import_batch_id_fkey` FOREIGN KEY (`import_batch_id`) REFERENCES `import_batches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `export_jobs` ADD CONSTRAINT `export_jobs_requested_by_fkey` FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `settings` ADD CONSTRAINT `settings_updated_by_fkey` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
