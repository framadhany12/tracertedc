# Reskin dasbor Tracer mengikuti "template vid.mp4"

Tanggal: 2026-11-21. Status: disetujui pemilik, dengan satu perubahan (pencarian topbar mencari data). Keputusan lain disetujui apa adanya.

## Tujuan

Seluruh area masuk (alumni, perusahaan, admin tracer, super admin) tampil seperti dasbor di `template vid.mp4`: permukaan gelap, aksen oranye, sidebar bergrup dengan pill aktif, topbar berisi tanggal dan aksi cepat, sapaan besar di atas halaman, kartu KPI, grafik dan papan tahap. Pilihan terang/gelap/sistem tetap ada.

Alasan: tampilan sekarang (biru TEDC, shell datar) tidak mirip template yang dijadikan acuan pemilik proyek. Pemilik ingin satu bahasa visual di seluruh web.

## Bukan tujuan

- Backend, skema database, endpoint, dan `packages/shared` tidak diubah sama sekali. Semua perubahan ada di `apps/web`.
- Halaman publik (beranda, masuk, daftar perusahaan, statistik publik) tetap biru TEDC. Logo tidak diubah.
- Bukan membangun ulang tata letak 50 halaman. Halaman yang tidak punya padanan di video (kuesioner, impor, audit, form) hanya ikut lewat token dan komponen bersama.
- Tidak menambah dependensi baru (GSAP di video tidak dipakai).

## Anti-tujuan

- Angka, sparkline, delta, atau kartu yang tidak punya data nyata dari API (R-17, R-38). Kartu "Today so far" di sidebar video dan sparkline KPI tidak dibuat, karena API tidak menyediakan deret waktunya.
- Oranye di mana-mana. Oranye adalah satu aksen: item menu aktif, tombol utama, satu kartu KPI fokus, seri utama grafik.
- Kontrol palsu. Pencarian topbar harus benar-benar bekerja, dan tidak boleh menjanjikan pencarian yang endpoint-nya tidak ada.

## Arah desain (Design Read)

Reading this as: dasbor kerja untuk alumni, mitra perusahaan, dan staf kampus, bahasa visual gelap dengan satu aksen oranye (mengikuti video yang diberikan pemilik), dial ENERGY 2 / RHYTHM 2 / MOTION 1.

- Alasan oranye: diminta pemilik lewat video. Biru TEDC tetap warna merek di halaman publik dan logo.
- Alasan Inter tetap dipakai: sudah terpasang, angka tabular sudah dipakai di semua kartu, tidak ada alasan merek untuk menggantinya.
- Alasan gelap sebagai bawaan: template-nya gelap dan pemilik meminta tampilannya sama. Pengunjung yang sudah memilih tema tidak berubah.

## Pendekatan yang dipertimbangkan

A. Hanya token dan shell. Cepat, tapi isi halaman terasa lama.
B. A ditambah komponen bersama dan 3 dasbor utama. **Dipilih pemilik.**
C. Bangun ulang tiap halaman. Terlalu besar, risiko merusak fungsi.

## Keputusan

### 1. Token dan cakupan warna

- Tambah satu lapisan token oranye yang menimpa `--brand`, `--brand-strong`, `--brand-deep`, `--brand-soft`, `--on-brand`, `--primary`, `--on-primary` dan `--chart-*` hanya di dalam pembungkus area masuk (kelas `app-theme` di akar `AppShell`). Halaman publik berada di luar pembungkus, jadi tetap biru tanpa menyentuh file halamannya. Ini keputusan saya: satu tempat berubah, 50 halaman ikut.
- Tema gelap: permukaan netral yang ada dipertahankan (sudah mendekati video), disesuaikan bila perlu supaya panel, sidebar, dan garis tipis mirip video.
- Tema terang: oranye lebih dalam supaya teks dan tombol lolos kontras. Oranye cerah hanya untuk isian non-teks (pill, batang grafik, kartu fokus).
- Batas kontras (R-25): teks 4.5:1, teks besar 3:1, termasuk teks di atas isian oranye. Bila putih di atas oranye cerah tidak lolos untuk teks kecil, pakai teks gelap atau oranye lebih dalam. Nilai akhir diverifikasi dengan hitungan kontras di kedua tema, bukan ditebak.
- Tag `info`, `warn`, dan `error` pada `Badge` tidak diubah. Status tidak boleh bergantung pada warna aksen.

### 2. Tema bawaan

- Pengunjung tanpa pilihan tersimpan mendapat tema gelap. Ubah bawaan `readMode` di `lib/theme.tsx` dan skrip awal di `index.html` dari `system` ke `dark`.
- Toggle tiga pilihan (terang, gelap, ikuti sistem) tidak berubah. Pilihan yang sudah tersimpan di `localStorage` dihormati.

### 3. Shell (`AppShell.tsx`)

- Sidebar: grup menu sudah ada, ubah item aktif menjadi pill oranye penuh, ikon dan label mengikuti. Mode ringkas dan laci mobile tetap bekerja.
- Topbar: sapaan peran dan cakupan tetap, ditambah tanggal hari ini (nyata), tombol cari-halaman, toggle tema, lonceng notifikasi, kartu pengguna ringkas.
- Pencarian topbar (diputuskan pemilik: mencari data, bukan hanya halaman): satu kotak dengan pintasan Ctrl/Cmd+K, hasil dikelompokkan. Kelompok "Halaman" selalu ada (menyaring menu milik pengguna dari `navFor`). Kelompok data memakai endpoint yang sudah ada, hanya GET, tanpa perubahan backend:
  - Alumni: lowongan lewat `GET /alumni/jobs?q=`. Kelompok ini tidak muncul selama `tracerCompleted` belum benar, sama seperti menu Lowongan yang terkunci.
  - Perusahaan (status `approved`): lowongan milik sendiri, disaring di klien dari `GET /employer/jobs`. Talenta lewat `GET /employer/talents` hanya bila endpoint itu menerima kata kunci (pembangun memeriksa; bila tidak, kelompok ini dilewati).
  - Admin tracer dan super admin: alumni lewat `GET /admin/alumni?q=` (cakupan jurusan sudah ditegakkan server). Perusahaan lewat `GET /admin/companies` yang disaring di klien, hanya untuk cakupan universitas.
  - Aturan: mulai pada 2 karakter, jeda 250 ms, permintaan lama dibatalkan, maksimal 5 hasil per kelompok, tiap hasil membuka halaman yang sudah ada. Isi hasil hanya field yang dikembalikan endpoint itu (nama, prodi, judul), tanpa menampilkan data sensitif tambahan.
  - Keadaan: memuat, kosong ("Tidak ada hasil untuk ..."), dan galat per kelompok (R-27). Navigasi panah, Enter membuka, Esc menutup, fokus kembali ke pemicu.
  - Hasil data tidak di-cache lebih lama dari data halaman terkait, memakai React Query dengan kunci khusus.
- Di ponsel, pencarian menjadi tombol ikon 44x44 yang membuka panel layar penuh yang sama.

### 4. Komponen bersama (`ui.tsx`, `index.css`, `StatParts.tsx`, `Charts.tsx`)

- `PageHeader`: judul besar bergaya sapaan, eyebrow dipertahankan bila ada fungsinya.
- `Card`, `Badge`, `Button`, tab dan pill pilihan (`Tabs` di StatisticsPage, filter di RecruitmentPage): radius dan permukaan mengikuti video, pill aktif oranye. Tombol utama tidak lagi pil penuh di mana-mana: pil hanya untuk tab dan filter, kontrol lain pakai radius sedang (R-11).
- `CountStat` varian `tile`: tambah varian `focus` berisi isian oranye, dipakai hanya pada satu kartu per halaman (R-01, alasan: titik fokus).
- `Charts.tsx`: seri utama oranye. `TrendChart` (tingkat pengisian per angkatan, data nyata) memakai gaya batang bertangkai seperti grafik video, tanpa garis target karena tidak ada target di API. Teks angka tetap ada dan tabel data tetap tersedia.
- Efek: tanpa glow, tanpa glassmorphism baru, bayangan hanya pada elemen yang terangkat (R-10, R-12, R-13).

### 5. Tiga dasbor

- **Statistik admin** (`StatisticsPage.tsx`): kartu KPI "Sudah mengisi" menjadi kartu fokus oranye, sapaan memakai nama admin dan tanggal. Isi dan data tidak berubah.
- **Beranda alumni** (`HomePage.tsx`): sapaan besar. Kartu "lanjutkan mengisi tracer" (satu tindakan yang diharapkan dari alumni) menjadi kartu fokus oranye. Ringkasan lamaran tetap kartu biasa.
- **Rekrutmen perusahaan** (`RecruitmentPage.tsx`): tambah papan tahap Diajukan, Ditinjau, Wawancara, Diterima, tiap kolom berisi jumlah total dan lowongan beserta jumlahnya pada tahap itu. Semua dari `applicationCounts` yang sudah dimuat halaman, tanpa panggilan API baru. Tabel yang ada tetap.

### 6. Responsif (antislop-layoutmobile)

- Tiga keadaan lebar, bukan dua: ponsel satu kolom, 600 sampai 1024 px dua kolom (kartu KPI dua atau tiga kolom), lebih lebar layout penuh. Dasar grid KPI yang sekarang sudah begini, dipertahankan.
- Papan tahap: di ponsel kolom bertumpuk, di tablet dua kolom, di desktop empat kolom. Tanpa scroll horizontal.
- Target sentuh 44x44 dengan jarak. Tidak ada interaksi hanya-hover (cari-halaman dan menu punya padanan tap).
- Padding dan ukuran huruf judul memakai skala ponsel sendiri. Header tetap, tidak lebih tinggi dari 64 px, tidak menutupi konten.

### 7. Gerak (MOTION 1)

- Yang sudah ada dipertahankan (hitung naik, reveal, transisi lebar batang), semuanya sudah menghormati reduced-motion.
- Opsional: indikator pill menu aktif bergeser dengan transisi CSS `transform`, tanpa dependensi. Dilewati bila memperumit mode ringkas atau laci.

### 8. Status kosong, memuat, galat

Tidak ada yang dihapus. Papan tahap baru punya keadaan kosong yang menyebut sebabnya ("Belum ada pelamar pada tahap ini") dan memakai `Loading` dan `ErrorState` halaman induk.

## Batasan teknis

- Tailwind 3.4, React 18, Vite. Warna lewat CSS variable `rgb(var(--x) / <alpha-value>)` seperti sekarang, tanpa hex mentah di komponen.
- `npm run typecheck -w @tracer/web` dan `npm run build -w @tracer/web` harus lolos.
- Tidak ada skrip yang menulis ulang CSS atau sumber (R-33). Semua perubahan di sumber.

## Verifikasi (R-35)

Jalankan aplikasi (XAMPP MySQL sudah ada, `npm start`), masuk dengan akun seed untuk keempat peran, buka tiga dasbor di tema gelap dan terang pada lebar ponsel (375), tablet (768), dan desktop (1280). Klik setiap kontrol baru (cari-halaman, toggle tema, pill menu, tab, filter) dan catat hasilnya. Periksa konsol tanpa galat, nol scroll horizontal, navigasi keyboard, dan kontras.

## Diserahkan ke pembangun

Nilai RGB persis oranye di kedua tema, nama kelas, urutan commit, dan apakah indikator pill bergeser jadi dikerjakan.

## Keputusan yang saya ambil sendiri (mohon diperiksa)

1. Pembungkus `app-theme` menimpa token di area masuk, bukan mengganti nilai global.
2. (Diubah oleh pemilik) Pencarian topbar mencari data lewat endpoint yang sudah ada, bukan hanya halaman. Tabel pencarian per peran ada di bagian 3.
3. Sparkline dan kartu "Today so far" tidak dibuat karena datanya tidak ada.
4. Tema gelap menjadi bawaan untuk pengunjung baru.
5. Tombol bukan lagi pil penuh. Pil hanya untuk tab dan filter.
6. Teks pada isian oranye mengikuti kontras, jadi bisa gelap, tidak selalu putih seperti di video.
