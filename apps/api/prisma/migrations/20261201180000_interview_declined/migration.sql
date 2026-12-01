-- Alumni dapat menjawab tidak melanjutkan wawancara (disertai alasan).
ALTER TABLE `interview_schedules` MODIFY `status` ENUM('proposed', 'confirmed', 'reschedule_requested', 'declined', 'cancelled', 'done') NOT NULL DEFAULT 'proposed';
