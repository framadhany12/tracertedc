# IKU 1 & Ekspor Kemdiktisaintek

## Peringatan regulasi

Definisi IKU 1 (lulusan mendapat pekerjaan layak, melanjutkan studi, atau berwiraswasta) beserta ambang dan bobotnya ditetapkan lewat Keputusan Menteri dan sudah beberapa kali direvisi. Skill ini **tidak** meng-hardcode angka regulasi: semua ambang dibaca dari tabel `settings`, dan nilai default di bawah adalah titik awal yang harus dicek ulang dengan Kepmen dan panduan tracer study Kemdiktisaintek yang berlaku saat aplikasi dibangun. Jika user memberikan dokumen regulasi terbaru, perbarui nilai default dan catat sumbernya di bagian "Sumber nilai" di akhir file ini.

## 1. Variabel IKU 1 & sumber datanya

| Variabel | Sumber utama | Nilai |
|---|---|---|
| Status saat ini | `career_entries` `is_current` → `activity_type` (+ `employment_type`) | bekerja (full/part time), wiraswasta, studi_lanjut, mencari_kerja |
| Masa tunggu kerja pertama | entri `bekerja`/`wiraswasta` dengan `start_date` paling awal vs `alumni.graduation_date` | bulan (bilangan bulat ≥ 0) |
| Kesesuaian bidang ilmu | `career_entries.field_relevance` entri current | tinggi / sedang / rendah |
| Tingkat pendapatan | `career_entries.salary_range_id` / `salary_amount` entri current | rentang `salary_ranges` |

Kuesioner yang disubmit mengisi `career_entries` (lewat `questions.maps_to`), sehingga kedua sumber selalu sama. Jika alumni belum pernah mengisi karir maupun kuesioner, `current_activity = belum_diketahui` dan tidak dihitung di pembilang maupun dilaporkan sebagai responden.

## 2. Perhitungan (IkuCalculator)

```text
waiting_months:
    first = entri bekerja/wiraswasta (tidak terhapus) dengan start_date terkecil
    jika tidak ada → NULL
    jika first.start_date <= graduation_date → 0      (sudah bekerja sebelum lulus)
    selain itu → selisih bulan penuh (graduation_date → first.start_date)
                 contoh: lulus 2025-08-20, mulai 2026-01-05 → 4 bulan

meets_salary_threshold (hanya untuk bekerja/wiraswasta):
    ump = regional_minimum_wages(province entri current, tahun start_date)
          → fallback provinsi kampus (settings 'institution.province') bila provinsi kosong
    gaji = salary_amount ?? nilai tengah salary_range (min jika max NULL)
    gaji >= settings['iku.ump_multiplier'] × ump

counts_for_iku1:
    studi_lanjut                                   → true
    bekerja/wiraswasta dengan waiting_months <= settings['iku.waiting_months_max']
        dan (meets_salary_threshold atau settings['iku.require_salary_threshold'] = false) → true
    lainnya                                         → false
```

Bobot capaian (jika regulasi yang berlaku memakai bobot per kategori) disimpan di `settings['iku.weights']` sebagai JSON, mis. `{"bekerja_layak":1.0,"bekerja_dibawah_ump":0.7,"wiraswasta":1.0,"studi_lanjut":1.0}`. Laporan menampilkan capaian tanpa bobot dan dengan bobot.

Default settings:

| Key | Default | Keterangan |
|---|---|---|
| `iku.waiting_months_max` | `6` | batas masa tunggu |
| `iku.ump_multiplier` | `1.2` | pengali UMP |
| `iku.require_salary_threshold` | `true` | |
| `iku.weights` | lihat di atas | verifikasi dengan Kepmen terbaru |
| `iku.cohort_offset_years` | `1` | tracer menargetkan lulusan 1 tahun sebelumnya |

Rumus capaian per prodi/kampus:
```
capaian_iku1 = Σ counts_for_iku1 (×bobot) / jumlah lulusan angkatan target yang merespons (status selesai)
response_rate = jumlah selesai / jumlah lulusan angkatan target
```
Tampilkan keduanya; capaian dengan response rate rendah perlu ditandai di dasbor karena tidak representatif.

## 3. Ekspor ke format tracerstudy.kemdiktisaintek.go.id

1. Super Admin mengunduh template impor massal resmi dari situs Kemdiktisaintek dan memasukkan urutan kolomnya ke `kemdikti_export_mappings` (satu baris per kolom, `template_version` mis. `2026.1`). Hanya satu versi yang `is_active_version = true`.
2. Setiap kolom memilih `source_type`:
   - `alumni_field` → `nim`, `name`, `email`, `phone`, `graduation_year`, `study_program.pddikti_code`, ...
   - `question_code` → jawaban kuesioner berdasarkan `questions.code` (mis. `f8`), memakai `question_options.value`
   - `iku_field` → kolom `alumni_iku_snapshots` (mis. `waiting_months`)
   - `constant` → nilai tetap (kode PT)
   - `formula` → nama fungsi formatter di `apps/api/src/modules/exports/formatters/` untuk kasus khusus
   - `value_map` mengonversi nilai internal ke kode Kemdikti, mis. `{"bekerja":"1","wiraswasta":"3","studi_lanjut":"4","mencari_kerja":"5"}`
3. Job BullMQ `exports:kemdikti` (ExcelJS streaming writer) mengambil respons `selesai` sesuai filter, menulis kolom persis sesuai urutan & header, format tanggal `YYYY-MM-DD` (atau sesuai template), angka tanpa pemisah ribuan, file xlsx/csv UTF-8.
4. Baris dengan kolom `is_required` kosong tetap diekspor dan dicantumkan di sheet/berkas `peringatan` agar admin bisa melengkapinya sebelum unggah.
5. Uji: test yang membandingkan header hasil ekspor dengan header template versi aktif harus selalu hijau.

Mengapa pemetaan disimpan di tabel, bukan di kode: template resmi bisa berubah tiap periode; admin dapat menyesuaikan tanpa deploy ulang.

## Sumber nilai

Belum diverifikasi terhadap dokumen regulasi spesifik. Tambahkan nomor Kepmen/panduan dan tanggal pengecekan di sini ketika sudah dicek.
