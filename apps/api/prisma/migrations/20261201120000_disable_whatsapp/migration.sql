-- Pengiriman WhatsApp dihapus dari aplikasi. Template WA dinonaktifkan (bukan dihapus) karena
-- riwayat outbound_messages lama masih merujuk ke template ini; nilai enum 'whatsapp' tetap ada untuk riwayat.
UPDATE `message_templates` SET `is_active` = 0 WHERE `channel` = 'whatsapp';

-- Pesan WA yang masih menunggu di antrean tidak akan pernah dikirim.
UPDATE `outbound_messages` SET `status` = 'skipped', `error_message` = 'Pengiriman WhatsApp dinonaktifkan'
 WHERE `channel` = 'whatsapp' AND `status` = 'queued';
