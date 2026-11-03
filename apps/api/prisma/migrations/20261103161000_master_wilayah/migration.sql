-- CreateTable
CREATE TABLE `region_countries` (
    `code` VARCHAR(2) NOT NULL,
    `name` VARCHAR(100) NOT NULL,

    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `region_provinces` (
    `code` VARCHAR(6) NOT NULL,
    `country_code` VARCHAR(2) NULL,
    `name` VARCHAR(100) NOT NULL,

    INDEX `idx_region_province_country`(`country_code`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `region_regencies` (
    `code` VARCHAR(6) NOT NULL,
    `province_code` VARCHAR(6) NOT NULL,
    `name` VARCHAR(100) NOT NULL,

    INDEX `idx_region_regency_province`(`province_code`),
    PRIMARY KEY (`code`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `region_provinces` ADD CONSTRAINT `region_provinces_country_code_fkey` FOREIGN KEY (`country_code`) REFERENCES `region_countries`(`code`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `region_regencies` ADD CONSTRAINT `region_regencies_province_code_fkey` FOREIGN KEY (`province_code`) REFERENCES `region_provinces`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

