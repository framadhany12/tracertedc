-- CreateTable
CREATE TABLE `seminars` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NOT NULL,
    `speaker` VARCHAR(300) NULL,
    `starts_at` TIMESTAMP(0) NOT NULL,
    `ends_at` TIMESTAMP(0) NULL,
    `mode` ENUM('offline', 'online', 'hybrid') NOT NULL DEFAULT 'offline',
    `location` VARCHAR(300) NULL,
    `meeting_url` VARCHAR(500) NULL,
    `quota` INTEGER UNSIGNED NULL,
    `registration_deadline` TIMESTAMP(0) NULL,
    `status` ENUM('draft', 'published', 'cancelled') NOT NULL DEFAULT 'draft',
    `created_by` BIGINT UNSIGNED NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,
    `deleted_at` TIMESTAMP(0) NULL,

    INDEX `idx_seminar_status_start`(`status`, `starts_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `seminar_registrations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `seminar_id` BIGINT UNSIGNED NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `email` VARCHAR(150) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `institution` VARCHAR(200) NULL,
    `participant_type` ENUM('alumni', 'mahasiswa', 'umum', 'perusahaan') NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `uq_seminar_email`(`seminar_id`, `email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `seminars` ADD CONSTRAINT `seminars_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `seminar_registrations` ADD CONSTRAINT `seminar_registrations_seminar_id_fkey` FOREIGN KEY (`seminar_id`) REFERENCES `seminars`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

