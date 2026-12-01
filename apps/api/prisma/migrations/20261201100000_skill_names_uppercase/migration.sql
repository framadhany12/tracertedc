-- Nama keahlian distandarkan UPPERCASE. Kolasi kolom tidak membedakan huruf besar/kecil,
-- jadi tidak ada bentrok indeks unik.
UPDATE `skills` SET `name` = UPPER(`name`);
