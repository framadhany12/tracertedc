-- AlterTable
ALTER TABLE `seminars` ADD COLUMN `status_before_cancel` ENUM('draft', 'pending', 'rejected', 'published', 'cancelled') NULL;

