-- Cakupan admin "fakultas" diganti cakupan per jurusan (prodi) di bawahnya, supaya akses admin tidak hilang.
INSERT INTO `admin_scopes` (`user_id`, `scope_level`, `study_program_id`, `created_at`, `updated_at`)
SELECT s.`user_id`, 'prodi', p.`id`, NOW(), NOW()
FROM `admin_scopes` s JOIN `study_programs` p ON p.`faculty_id` = s.`faculty_id`
WHERE s.`scope_level` = 'fakultas';
DELETE FROM `admin_scopes` WHERE `scope_level` = 'fakultas';

-- DropForeignKey
ALTER TABLE `admin_scopes` DROP FOREIGN KEY `admin_scopes_faculty_id_fkey`;

-- DropForeignKey
ALTER TABLE `study_programs` DROP FOREIGN KEY `study_programs_faculty_id_fkey`;

-- AlterTable
ALTER TABLE `admin_scopes` DROP COLUMN `faculty_id`,
    MODIFY `scope_level` ENUM('universitas', 'prodi') NOT NULL;

-- AlterTable
ALTER TABLE `study_programs` DROP COLUMN `faculty_id`;

-- DropTable
DROP TABLE `faculties`;

