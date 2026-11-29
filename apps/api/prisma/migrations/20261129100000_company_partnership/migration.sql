-- AlterTable
ALTER TABLE `companies` ADD COLUMN `contact_email` VARCHAR(150) NULL,
    ADD COLUMN `contact_name` VARCHAR(150) NULL,
    ADD COLUMN `contact_phone` VARCHAR(20) NULL,
    ADD COLUMN `contact_position` VARCHAR(100) NULL;

-- CreateTable
CREATE TABLE `company_study_programs` (
    `company_id` BIGINT UNSIGNED NOT NULL,
    `study_program_id` BIGINT UNSIGNED NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`company_id`, `study_program_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cooperation_requests` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` BIGINT UNSIGNED NOT NULL,
    `submitted_by` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('rekrutmen', 'magang', 'penelitian', 'pelatihan', 'praktisi_mengajar', 'lainnya') NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NOT NULL,
    `proposed_start_date` DATE NULL,
    `status` ENUM('submitted', 'in_review', 'accepted', 'rejected', 'cancelled') NOT NULL DEFAULT 'submitted',
    `response_note` VARCHAR(1000) NULL,
    `reviewed_by` BIGINT UNSIGNED NULL,
    `reviewed_at` TIMESTAMP(0) NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    INDEX `idx_coop_company_status`(`company_id`, `status`),
    INDEX `idx_coop_status`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cooperation_request_study_programs` (
    `cooperation_request_id` BIGINT UNSIGNED NOT NULL,
    `study_program_id` BIGINT UNSIGNED NOT NULL,

    PRIMARY KEY (`cooperation_request_id`, `study_program_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `company_study_programs` ADD CONSTRAINT `company_study_programs_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_study_programs` ADD CONSTRAINT `company_study_programs_study_program_id_fkey` FOREIGN KEY (`study_program_id`) REFERENCES `study_programs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cooperation_requests` ADD CONSTRAINT `cooperation_requests_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cooperation_requests` ADD CONSTRAINT `cooperation_requests_submitted_by_fkey` FOREIGN KEY (`submitted_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cooperation_requests` ADD CONSTRAINT `cooperation_requests_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cooperation_request_study_programs` ADD CONSTRAINT `cooperation_request_study_programs_cooperation_request_id_fkey` FOREIGN KEY (`cooperation_request_id`) REFERENCES `cooperation_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cooperation_request_study_programs` ADD CONSTRAINT `cooperation_request_study_programs_study_program_id_fkey` FOREIGN KEY (`study_program_id`) REFERENCES `study_programs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

