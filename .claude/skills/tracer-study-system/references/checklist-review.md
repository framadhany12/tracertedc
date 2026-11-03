# Checklist Review Rancangan & Implementasi

Pakai saat menyempurnakan dokumen rancangan atau mereview PR. Setiap butir menyebut alur terkait di `alur-lengkap.md`. Butir yang tidak terjawab oleh dokumen/kode = celah yang dilaporkan.

## A. Kelengkapan setiap alur
Untuk setiap alur, cek bahwa dokumen/kode menjawab:
- [ ] Siapa aktornya dan apa prasyaratnya?
- [ ] Apa state awal dan state akhir? Apakah semua transisi state terdaftar (tidak ada status "menggantung")?
- [ ] Apa yang terjadi jika gagal (validasi, timeout, data tidak ada, hak akses kurang)?
- [ ] Siapa yang diberi notifikasi, lewat channel apa?
- [ ] Apakah tercatat di audit log (untuk aksi admin)?
- [ ] Tabel mana yang tersentuh, dan apakah dalam satu transaksi bila lebih dari satu?

## B. Akun & data alumni (B1–B5)
- [ ] Impor punya pratinjau, laporan error, dan aturan upsert NIM.
- [ ] Alumni tanpa kontak tertangani.
- [ ] Token aktivasi punya masa berlaku, sekali pakai, bisa dicabut, disimpan sebagai hash.
- [ ] Ada alur lupa password & kirim ulang aktivasi yang tidak membocorkan keberadaan NIM.
- [ ] Persetujuan pemrosesan data pribadi (UU PDP) dicatat.
- [ ] Tidak ada sign-up publik alumni.

## C. Tracer (C1–C4)
- [ ] Ada konsep periode & angkatan target (bukan satu kuesioner abadi).
- [ ] Kuesioner berversi; versi yang dipakai terkunci.
- [ ] Logika kondisi pertanyaan didefinisikan dan divalidasi di server.
- [ ] Autosave dan transisi `belum_mengisi → sedang_mengisi → selesai` jelas.
- [ ] Periode berakhir saat alumni masih mengisi: perilaku jelas.
- [ ] Gate job portal dicek di API, bukan hanya UI.
- [ ] Reminder punya throttle, log, dan rekap hasil.
- [ ] Koreksi respons selesai punya jalur resmi (buka ulang + audit).

## D. Perusahaan (D1–D2)
- [ ] Verifikasi email & dokumen legalitas.
- [ ] Reject wajib alasan dan bisa ajukan ulang.
- [ ] Suspend berdampak ke loker & lamaran aktif.
- [ ] Duplikasi perusahaan (NIB) dicegah; multi-recruiter dipertimbangkan.

## E. Rekrutmen (E1–E5)
- [ ] State loker lengkap termasuk auto-close (deadline, kuota).
- [ ] Satu lamaran per loker per alumni; withdraw tersedia.
- [ ] Snapshot CV saat melamar.
- [ ] State machine ATS lengkap: transisi terlarang ditolak, status final tidak bisa diubah, riwayat status disimpan.
- [ ] `interview` disertai jadwal & konfirmasi alumni.
- [ ] `hired` memperbarui riwayat karir (dengan konfirmasi alumni).
- [ ] Chat hanya dibuka dengan konteks rekrutmen; ada pelaporan pesan.
- [ ] Talent search menghormati privasi (opt-in, kontak tersembunyi).

## F. Karir (F1–F2)
- [ ] Entri lama tidak ditimpa; tepat satu current.
- [ ] Penanganan entri mundur tanggal (riwayat lama).
- [ ] Jenis aktivitas non-kerja (wiraswasta, studi lanjut, mencari kerja) didukung.
- [ ] Perubahan karir menghitung ulang IKU.

## G. Pelaporan
- [ ] Rumus masa tunggu & capaian IKU tertulis eksplisit, ambang dapat dikonfigurasi.
- [ ] Ekspor dipetakan ke template resmi berversi; header diuji.
- [ ] Statistik dihitung di backend dan menghormati scope admin.

## H. Non-fungsional
- [ ] RBAC + scope admin ditegakkan di query/policy.
- [ ] Rate limit login, OTP, lupa password, undangan talent.
- [ ] File privat via signed URL.
- [ ] Kredensial integrasi terenkripsi.
- [ ] Semua pengiriman email/WA lewat queue & tercatat.
- [ ] Hak subjek data: unduh data diri, penghapusan/anonimisasi.
- [ ] Strategi backup DB & retensi file ekspor.

## Format laporan
Gunakan format di `SKILL.md` bagian "Cara kerja saat mereview". Urutkan celah dari dampak tertinggi: (1) data IKU salah/hilang, (2) kebocoran data pribadi / hak akses, (3) alur buntu bagi pengguna, (4) kenyamanan.
