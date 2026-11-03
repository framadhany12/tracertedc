-- Indeks baru dibuat lebih dulu: foreign key questionnaire_id butuh indeks yang diawali kolom itu.
-- CreateIndex
CREATE INDEX `idx_question_code` ON `questions`(`questionnaire_id`, `code`);

-- DropIndex
DROP INDEX `uq_question_code` ON `questions`;
