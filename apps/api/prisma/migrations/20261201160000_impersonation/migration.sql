-- "Login as" jurusan: sesi milik akun admin jurusan/prodi yang dipakai super admin / admin universitas.
ALTER TABLE `refresh_tokens` ADD COLUMN `impersonator_id` BIGINT UNSIGNED NULL;
