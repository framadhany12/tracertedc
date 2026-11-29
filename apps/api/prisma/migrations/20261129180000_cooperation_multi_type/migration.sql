-- Jenis kerja sama kini boleh lebih dari satu per pengajuan.
-- Urutan sengaja: buat tabel, salin jenis lama, baru hapus kolom lama (agar data tidak hilang).

-- CreateTable
CREATE TABLE `cooperation_request_types` (
    `cooperation_request_id` BIGINT UNSIGNED NOT NULL,
    `type` ENUM('rekrutmen', 'magang', 'penelitian', 'pelatihan', 'praktisi_mengajar', 'lainnya') NOT NULL,

    PRIMARY KEY (`cooperation_request_id`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Salin jenis tunggal dari pengajuan yang sudah ada.
INSERT INTO `cooperation_request_types` (`cooperation_request_id`, `type`)
SELECT `id`, `type` FROM `cooperation_requests`;

-- AddForeignKey
ALTER TABLE `cooperation_request_types` ADD CONSTRAINT `cooperation_request_types_cooperation_request_id_fkey` FOREIGN KEY (`cooperation_request_id`) REFERENCES `cooperation_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE `cooperation_requests` DROP COLUMN `type`;
