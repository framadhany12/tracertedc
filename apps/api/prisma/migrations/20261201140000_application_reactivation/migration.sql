-- Lamaran yang ditarik boleh diaktifkan kembali oleh alumni sendiri satu kali.
ALTER TABLE `job_applications` ADD COLUMN `reactivation_count` TINYINT UNSIGNED NOT NULL DEFAULT 0;
