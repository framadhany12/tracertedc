-- AlterTable
ALTER TABLE `job_postings` ADD COLUMN `review_note` VARCHAR(500) NULL,
    ADD COLUMN `reviewed_at` TIMESTAMP(0) NULL,
    ADD COLUMN `reviewed_by` BIGINT UNSIGNED NULL,
    ADD COLUMN `submitted_at` TIMESTAMP(0) NULL,
    MODIFY `status` ENUM('draft', 'pending', 'rejected', 'published', 'closed') NOT NULL DEFAULT 'draft';

-- AddForeignKey
ALTER TABLE `job_postings` ADD CONSTRAINT `job_postings_reviewed_by_fkey` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

