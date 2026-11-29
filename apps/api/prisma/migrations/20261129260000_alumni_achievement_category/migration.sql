-- AlterTable
ALTER TABLE `alumni_certifications` ADD COLUMN `category` ENUM('sertifikasi', 'pelatihan', 'seminar', 'organisasi') NOT NULL DEFAULT 'sertifikasi',
    ADD COLUMN `role` VARCHAR(150) NULL;

-- CreateIndex
CREATE INDEX `idx_cert_alumni_category` ON `alumni_certifications`(`alumni_id`, `category`);

