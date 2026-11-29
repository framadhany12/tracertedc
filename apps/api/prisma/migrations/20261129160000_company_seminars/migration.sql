-- AlterTable
ALTER TABLE `seminars` ADD COLUMN `company_id` BIGINT UNSIGNED NULL,
    ADD COLUMN `review_note` VARCHAR(500) NULL,
    ADD COLUMN `reviewed_at` TIMESTAMP(0) NULL,
    ADD COLUMN `reviewed_by` BIGINT UNSIGNED NULL,
    ADD COLUMN `submitted_at` TIMESTAMP(0) NULL,
    MODIFY `status` ENUM('draft', 'pending', 'rejected', 'published', 'cancelled') NOT NULL DEFAULT 'draft';

-- CreateIndex
CREATE INDEX `idx_seminar_company` ON `seminars`(`company_id`);

-- AddForeignKey
ALTER TABLE `seminars` ADD CONSTRAINT `seminars_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `seminars` ADD CONSTRAINT `seminars_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

