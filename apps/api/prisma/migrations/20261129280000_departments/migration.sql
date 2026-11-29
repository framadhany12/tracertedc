-- AlterTable
ALTER TABLE `study_programs` ADD COLUMN `department_id` BIGINT UNSIGNED NULL;

-- AlterTable
ALTER TABLE `admin_scopes` ADD COLUMN `department_id` BIGINT UNSIGNED NULL,
    MODIFY `scope_level` ENUM('universitas', 'jurusan', 'prodi') NOT NULL;

-- CreateTable
CREATE TABLE `departments` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `code` VARCHAR(20) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NOT NULL,

    UNIQUE INDEX `departments_name_key`(`name`),
    UNIQUE INDEX `departments_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `idx_prodi_department` ON `study_programs`(`department_id`);

-- AddForeignKey
ALTER TABLE `study_programs` ADD CONSTRAINT `study_programs_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `admin_scopes` ADD CONSTRAINT `admin_scopes_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

