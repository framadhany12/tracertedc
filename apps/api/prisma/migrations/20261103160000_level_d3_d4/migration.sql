-- Politeknik TEDC hanya D3 & D4. Jurusan berjenjang lain harus diubah/dihapus dulu lewat menu Jurusan;
-- tanpa itu MODIFY di bawah gagal (strict mode) alih-alih mengosongkan nilainya.
SET @sql_mode_lama = @@SESSION.sql_mode;
SET SESSION sql_mode = CONCAT(@@SESSION.sql_mode, ',STRICT_TRANS_TABLES');

-- AlterTable
ALTER TABLE `study_programs` MODIFY `level` ENUM('D3', 'D4') NOT NULL;

SET SESSION sql_mode = @sql_mode_lama;
