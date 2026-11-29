-- AlterTable
ALTER TABLE `tracer_responses` ADD COLUMN `last_revised_at` TIMESTAMP(0) NULL,
    ADD COLUMN `revision_draft` JSON NULL,
    ADD COLUMN `revision_started_at` TIMESTAMP(0) NULL;

-- CreateTable
CREATE TABLE `tracer_response_revisions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `tracer_response_id` BIGINT UNSIGNED NOT NULL,
    `revision_no` SMALLINT UNSIGNED NOT NULL,
    `submitted_at` TIMESTAMP(0) NOT NULL,
    `answers` JSON NOT NULL,
    `created_at` TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `uq_response_revision`(`tracer_response_id`, `revision_no`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `tracer_response_revisions` ADD CONSTRAINT `tracer_response_revisions_tracer_response_id_fkey` FOREIGN KEY (`tracer_response_id`) REFERENCES `tracer_responses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: respons yang sudah selesai sebelum fitur riwayat mendapat revisi #1 dari jawaban saat ini.
-- GROUP_CONCAT dipakai (bukan JSON_ARRAYAGG) agar jalan di MySQL 8 maupun MariaDB 10.4.
SET SESSION group_concat_max_len = 16777216;
INSERT INTO `tracer_response_revisions` (`tracer_response_id`, `revision_no`, `submitted_at`, `answers`)
SELECT r.`id`, 1, COALESCE(r.`submitted_at`, r.`updated_at`),
  COALESCE(
    (SELECT CONCAT('[', GROUP_CONCAT(JSON_OBJECT(
        'questionId', CAST(a.`question_id` AS CHAR),
        'valueText', a.`value_text`,
        'valueNumber', CAST(a.`value_number` AS CHAR),
        'valueDate', DATE_FORMAT(a.`value_date`, '%Y-%m-%d'),
        'valueOptions', JSON_EXTRACT(a.`value_options`, '$')) SEPARATOR ','), ']')
     FROM `tracer_answers` a WHERE a.`tracer_response_id` = r.`id`),
    '[]')
FROM `tracer_responses` r
WHERE r.`status` = 'selesai';
