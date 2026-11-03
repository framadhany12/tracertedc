-- DropForeignKey
ALTER TABLE `sync_logs` DROP FOREIGN KEY `sync_logs_api_integration_id_fkey`;

-- DropForeignKey
ALTER TABLE `sync_logs` DROP FOREIGN KEY `sync_logs_import_batch_id_fkey`;

-- AlterTable
ALTER TABLE `alumni` DROP COLUMN `pddikti_id`;

-- AlterTable
ALTER TABLE `import_batches` MODIFY `source` ENUM('file') NOT NULL DEFAULT 'file';

-- DropTable
DROP TABLE `api_integrations`;

-- DropTable
DROP TABLE `sync_logs`;

