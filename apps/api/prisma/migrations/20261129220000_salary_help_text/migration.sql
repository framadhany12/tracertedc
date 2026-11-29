-- Isian gaji (F505) kini memakai input berpemisah ribuan; petunjuk lama "tanpa titik dan koma" jadi menyesatkan.
-- Hanya mengganti kalimat petunjuk, tidak menyentuh jawaban alumni.
UPDATE `questions`
SET `help_text` = REPLACE(
  `help_text`,
  'Tulis dengan angka tanpa titik dan koma, contoh 5000000.',
  'Cukup ketik angkanya, contoh 5000000; titik pemisah ribuan muncul otomatis (5.000.000).'
)
WHERE `maps_to` = 'salary_amount' AND `help_text` LIKE '%tanpa titik dan koma%';
