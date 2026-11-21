# Reskin dasbor Tracer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seluruh area masuk Tracer tampil seperti `template vid.mp4` (gelap, aksen oranye, sidebar pill, topbar dengan pencarian data, kartu fokus, grafik, papan tahap) tanpa menyentuh backend.

**Architecture:** Oranye diterapkan sebagai penimpaan token CSS di dalam pembungkus `.app-theme` pada `AppShell`, jadi halaman publik tetap biru dan 50 halaman ikut tanpa diedit. Logika murni (mode tema, label hari, pencarian, papan tahap, kontras) dipisah ke file tanpa impor runtime supaya bisa diuji dengan `node --test` (Node 24 menjalankan `.ts` langsung), tanpa dependensi baru.

**Tech Stack:** React 18, Vite 5, Tailwind 3.4, React Query 5, react-router 6, TypeScript 5.9. Pengujian: `node:test` bawaan Node.

**Spec:** `docs/superpowers/specs/2026-11-21-tracer-dashboard-reskin-design.md`

**Commit:** tidak ada langkah commit. Pemilik belum meminta commit, jadi jangan commit kecuali diminta.

## Global Constraints

- Hanya `apps/web`, `scripts/`, dan `docs/` yang boleh diubah. `apps/api` dan `packages/shared` tidak boleh disentuh sama sekali.
- Tidak menambah dependensi npm. Tidak memakai GSAP.
- Halaman publik (`/`, `/statistik`, `/masuk`, `/daftar-perusahaan`, aktivasi, lupa/reset sandi, verifikasi email) tetap biru TEDC. Logo tidak diubah.
- Warna lewat CSS variable `rgb(var(--x) / <alpha-value>)`. Tidak ada hex mentah di komponen.
- Kontras WCAG AA: teks 4.5:1, teks besar 3:1, non-teks 3:1 (R-25), di tema terang dan gelap.
- Dilarang: em dash di teks UI (R-02), angka atau sparkline tanpa data nyata (R-17, R-38), glow, glassmorphism baru, bayangan pada semua kartu (R-10, R-12, R-13), pil penuh pada tombol (R-11), skrip yang menulis ulang CSS (R-33).
- Oranye adalah satu aksen: pill menu aktif, tombol utama, satu kartu fokus per halaman, seri utama grafik. Status memakai hijau (selesai), kuning (menunggu), merah (galat), bukan oranye.
- Setiap keadaan memuat, kosong, dan galat tetap ada (R-27). Target sentuh 44x44. Tidak ada interaksi hanya-hover. Tidak ada scroll horizontal.
- Typecheck `npm run typecheck -w @tracer/web` dan build `npm run build -w @tracer/web` harus lolos di akhir setiap tugas yang mengubah `.ts` atau `.tsx`.
- Tema bawaan pengunjung baru: gelap. Toggle terang/gelap/sistem tetap, pilihan tersimpan dihormati.

## Review Focus

1. Akun dengan `twoFactorSetupRequired` atau `mustChangePassword` hanya punya menu "Keamanan akun" dan server menolak API lain. Pencarian tidak boleh memanggil API apa pun untuk akun ini (Task 4).
2. Pengguna yang memilih "Ikuti sistem" harus tetap "Ikuti sistem" setelah muat ulang, bukan jatuh ke gelap karena bawaan berubah (Task 2).
3. Kata kunci berisi spasi saja, satu huruf, atau karakter khusus (`a&b=c`, `%`, `?`) tidak boleh memicu permintaan atau merusak URL (Task 4).
4. Alumni yang belum menyelesaikan tracer, perusahaan yang belum `approved`, dan admin cakupan jurusan tidak boleh melihat sumber yang ditolak server (Task 4).
5. Papan tahap: lowongan tanpa pelamar, kunci status yang hilang dari `applicationCounts` (tipe `Partial`), dan tahap berisi nol harus tampil jujur, bukan baris kosong atau `NaN` (Task 9).

## File Structure

| File | Tanggung jawab |
|---|---|
| `scripts/contrast.mjs` | Pustaka murni: `contrastRatio`, `parseTokenBlock`. |
| `scripts/contrast.test.mjs` | Uji pustaka kontras. |
| `scripts/check-contrast.mjs` | CLI: memeriksa pasangan warna di `index.css`, keluar non-nol bila gagal. |
| `apps/web/src/index.css` | Token oranye `.app-theme`, token `success`. |
| `apps/web/tailwind.config.js` | Daftarkan `success`, `success-soft`. |
| `apps/web/src/lib/themeMode.ts` | Murni: `ThemeMode`, `DEFAULT_MODE`, `parseStoredMode`. |
| `apps/web/src/lib/theme.tsx` | Memakai `themeMode.ts`, selalu menyimpan pilihan. |
| `apps/web/src/lib/dayLabel.ts` | Murni: `todayLabel`, `greetingFor`. |
| `apps/web/src/lib/globalSearch.ts` | Murni: aturan dan penyaring pencarian. |
| `apps/web/src/components/nav.ts` | `navFor`, `roleLabel`, tipe menu (dipindah dari `AppShell`). |
| `apps/web/src/components/AppShell.tsx` | Pembungkus `app-theme`, pill aktif, topbar. |
| `apps/web/src/components/search/useGlobalSearch.ts` | Hook data pencarian per peran. |
| `apps/web/src/components/search/SearchPalette.tsx` | Dialog pencarian dan tombol pemicu. |
| `apps/web/src/components/ui.tsx` | Bentuk tombol, `pillClass`, tone `success`. |
| `apps/web/src/components/stats/StatParts.tsx`, `Charts.tsx` | Kartu fokus, seri grafik, lollipop. |
| `apps/web/src/pages/employer/stageBoard.ts`, `StageBoard.tsx` | Logika dan tampilan papan tahap. |
| `apps/web/tests/*.test.ts` | Uji logika murni (di luar `src`, jadi tidak ikut `tsc`). |

---

### Task 1: Token oranye, token success, dan pemeriksa kontras

**Files:**
- Create: `scripts/contrast.mjs`, `scripts/contrast.test.mjs`, `scripts/check-contrast.mjs`
- Modify: `apps/web/src/index.css`, `apps/web/tailwind.config.js`, `package.json` (root, tambah skrip)

**Interfaces:**
- Produces: `contrastRatio(a: [number, number, number], b: [number, number, number]): number`; `parseTokenBlock(css: string, selector: string): Record<string, [number, number, number]>` (membaca `--nama: r g b;` dari blok dengan selektor persis itu); kelas CSS `.app-theme` dan `:root[data-theme='dark'] .app-theme`; variable `--success`, `--success-soft`; warna Tailwind `success`, `success-soft`.

- [ ] **Step 1: Tulis uji pustaka kontras** di `scripts/contrast.test.mjs` (`node:test`): `contrastRatio([0,0,0],[255,255,255])` bernilai 21 (toleransi 0.01); `contrastRatio([119,119,119],[255,255,255])` antara 4.4 dan 4.6; `parseTokenBlock(':root { --a: 1 2 3; --b: 4 5 6; }', ':root')` sama dengan `{ a: [1,2,3], b: [4,5,6] }`; selektor yang tidak ada mengembalikan `{}`.
- [ ] **Step 2: Jalankan** `node --test scripts/contrast.test.mjs`. Harapan: GAGAL (modul belum ada).
- [ ] **Step 3: Implementasi `scripts/contrast.mjs`**: luminansi relatif WCAG 2.x dari sRGB; `parseTokenBlock` mencari blok `selector {` sampai `}` pertama (selektor dibandingkan sebagai teks persis, spasi dinormalisasi).
- [ ] **Step 4: Jalankan uji lagi.** Harapan: LULUS.
- [ ] **Step 5: Tambah token di `index.css`.** Di `:root` dan `:root[data-theme='dark']` tambah `--success` dan `--success-soft` (terang: `21 128 61` dan `220 252 231`; gelap: `74 222 128` dan `14 40 24`). Di bawah blok tema, tambah dua blok `.app-theme` (terang) dan `:root[data-theme='dark'] .app-theme` (gelap) yang menimpa `--brand`, `--brand-strong`, `--brand-deep`, `--brand-soft`, `--on-brand`, `--primary`, `--on-primary`, `--chart-1` sampai `--chart-5`. Nilai awal terang: brand `234 88 12`, brand-strong `194 65 12`, brand-deep `154 52 18`, brand-soft `255 237 213`, on-brand `255 255 255`, primary `194 65 12`, on-primary `255 255 255`. Nilai awal gelap: brand `255 90 31`, brand-strong `255 122 69`, brand-deep `255 160 120`, brand-soft `58 28 16`, on-brand `24 12 6`, primary `255 122 69`, on-primary `24 12 6`. Seri grafik: `chart-1` = brand, `chart-2` = tag, `chart-3` netral terang, `chart-4` = warn, `chart-5` = muted. Nilai ini hanya titik awal, penentunya adalah Step 7. Perbarui komentar di kepala `index.css` agar menyebut dua lapisan (biru TEDC publik, oranye area masuk).
- [ ] **Step 6: Tailwind**: tambah `success: v('success')` dan `'success-soft': v('success-soft')` di `tailwind.config.js`.
- [ ] **Step 7: Tulis `scripts/check-contrast.mjs`.** Membaca `apps/web/src/index.css`, menggabungkan token `:root` dengan `.app-theme` (terang) dan `:root[data-theme='dark']` dengan `:root[data-theme='dark'] .app-theme` (gelap), lalu memeriksa pasangan berikut di kedua tema, mencetak satu baris per pasangan, keluar 1 bila ada yang di bawah ambang. Teks 4.5: `brand-strong` di atas `panel`; `brand-strong` di atas `page`; `brand-deep` di atas `brand-soft`; `on-brand` di atas `brand-strong`; `on-primary` di atas `primary`; `success` di atas `panel`; `success` di atas `success-soft`; `warn` di atas `warn-soft`; `error` di atas `error-soft`; `ink` di atas `panel`; `steel` di atas `panel`. Non-teks 3.0: `brand` di atas `panel`; `brand-deep` di atas `page` (cincin fokus). Tambah skrip root `"check:contrast": "node scripts/check-contrast.mjs"`.
- [ ] **Step 8: Jalankan** `npm run check:contrast`. Sesuaikan nilai RGB di Step 5 sampai semua baris lulus. Harapan: keluar 0.
- [ ] **Step 9: Verifikasi** `npm run typecheck -w @tracer/web`. Harapan: lulus.

### Task 2: Tema bawaan gelap, pilihan sistem tetap tersimpan

**Files:**
- Create: `apps/web/src/lib/themeMode.ts`, `apps/web/tests/themeMode.test.ts`
- Modify: `apps/web/src/lib/theme.tsx`, `apps/web/index.html`

**Interfaces:**
- Produces: `type ThemeMode = 'system' | 'light' | 'dark'`; `const DEFAULT_MODE: ThemeMode` bernilai `'dark'`; `parseStoredMode(saved: string | null): ThemeMode`. `theme.tsx` tetap mengekspor `ThemeMode` (via `export type { ThemeMode } from './themeMode'`) karena `ThemeToggle` mengimpornya dari sana.

- [ ] **Step 1: Uji** `themeMode.test.ts` (`node:test`, impor `../src/lib/themeMode.ts`): `parseStoredMode(null)` = `'dark'`; `'light'` = `'light'`; `'dark'` = `'dark'`; `'system'` = `'system'`; `'ungu'` = `'dark'`; `''` = `'dark'`.
- [ ] **Step 2: Jalankan** `node --test apps/web/tests/themeMode.test.ts`. Harapan: GAGAL.
- [ ] **Step 3: Implementasi `themeMode.ts`** tanpa impor apa pun.
- [ ] **Step 4: `theme.tsx`**: `readMode` memakai `parseStoredMode(localStorage.getItem(KEY))` (galat penyimpanan mengembalikan `DEFAULT_MODE`); `setMode` sekarang selalu `localStorage.setItem(KEY, m)` termasuk `'system'` (hapus cabang `removeItem`, karena kunci kosong kini berarti gelap).
- [ ] **Step 5: `index.html`**: skrip awal memakai bawaan `'dark'` saat kunci kosong atau tidak dikenal, dan tetap menghormati `'system'`, `'light'`, `'dark'`. Tambah komentar satu baris bahwa logikanya harus sama dengan `themeMode.ts`.
- [ ] **Step 6: Jalankan** uji. Harapan: LULUS. Lalu typecheck. Harapan: lulus.
- [ ] **Step 7: Tambah skrip** `"test": "node --test tests/"` di `apps/web/package.json` dan pastikan `npm test -w @tracer/web` menjalankan semua uji di `apps/web/tests`.

### Task 3: Label hari, pemisahan menu, dan shell oranye

**Files:**
- Create: `apps/web/src/lib/dayLabel.ts`, `apps/web/tests/dayLabel.test.ts`, `apps/web/src/components/nav.ts`
- Modify: `apps/web/src/components/AppShell.tsx`, `apps/web/src/components/ThemeToggle.tsx`

**Interfaces:**
- Produces: `todayLabel(now: Date): string`; `greetingFor(now: Date): 'Selamat pagi' | 'Selamat siang' | 'Selamat sore' | 'Selamat malam'`; dari `nav.ts`: `interface NavItem`, `type NavGroup`, `navFor(user: MeResponse): NavGroup[]`, `roleLabel: Record<MeResponse['role'], string>` (isi dan perilaku sama persis dengan versi sekarang di `AppShell`).

- [ ] **Step 1: Uji** `dayLabel.test.ts`: `todayLabel(new Date(2026, 10, 21))` sama dengan `'Sabtu, 21 November 2026'` (jalankan sekali untuk memastikan keluaran ICU `id-ID`; bila pemisahnya berbeda, ubah ekspektasi ke keluaran nyata lalu kunci); `greetingFor` pada jam 4, 10 = pagi; 11, 14 = siang; 15, 17 = sore; 18, 23, 0, 3 = malam.
- [ ] **Step 2: Jalankan.** Harapan: GAGAL. Implementasi `dayLabel.ts` tanpa impor (`Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })`). Jalankan lagi. Harapan: LULUS.
- [ ] **Step 3: Pindahkan** `NavItem`, `NavGroup`, `navFor`, `roleLabel` dari `AppShell.tsx` ke `nav.ts` tanpa mengubah perilaku, lalu impor dari sana. Typecheck harus lulus sebelum lanjut.
- [ ] **Step 4: `AppShell.tsx`**: tambah kelas `app-theme` pada elemen akar. Item menu aktif menjadi pill `bg-brand-strong text-on-brand font-medium` (ikon dan label ikut, badge hitungan tetap terbaca). Topbar desktop menampilkan `todayLabel(new Date())` di sebelah peran dan cakupan, lalu (disiapkan di Task 5) tempat tombol pencarian, `ThemeToggle`, lonceng, dan kartu pengguna ringkas. Tinggi topbar tetap 64 px. Mode ringkas dan laci mobile tetap bekerja.
- [ ] **Step 5: `ThemeToggle.tsx`**: pilihan aktif memakai `bg-brand-strong text-on-brand` agar sejalan dengan pill menu di dalam shell dan tetap biru di luar shell (token mengikuti pembungkus).
- [ ] **Step 6 (opsional, lewati bila memperumit mode ringkas atau laci):** indikator pill bergeser dengan transisi CSS `transform`, tanpa dependensi, mati saat `prefers-reduced-motion`.
- [ ] **Step 7: Verifikasi** typecheck dan build lulus, `npm test -w @tracer/web` lulus.

### Task 4: Logika pencarian murni

**Files:**
- Create: `apps/web/src/lib/globalSearch.ts`, `apps/web/tests/globalSearch.test.ts`

**Interfaces:**
- Produces (semua di `globalSearch.ts`, tanpa impor runtime):
  - `type SearchGroup = 'Halaman' | 'Lowongan' | 'Alumni' | 'Perusahaan'`
  - `interface SearchHit { key: string; group: SearchGroup; title: string; subtitle?: string; to: string }`
  - `type SearchSource = 'jobs' | 'employerJobs' | 'alumni' | 'companies'`
  - `const MIN_CHARS = 2`, `const MAX_PER_GROUP = 5`
  - `normalizeNeedle(raw: string): string` (trim, spasi ganda jadi satu, huruf kecil)
  - `shouldSearch(raw: string): boolean` (true bila hasil `normalizeNeedle` sedikitnya `MIN_CHARS`)
  - `matchPages(pages: { to: string; label: string }[], raw: string): SearchHit[]` (grup `Halaman`, `key` = `page:${to}`, mencocokkan label)
  - `sourcesFor(u: { role: 'alumni' | 'employer' | 'admin_tracer' | 'super_admin'; tracerCompleted?: boolean; companyStatus?: string | null; adminScope?: string | null; twoFactorSetupRequired?: boolean; mustChangePassword?: boolean }): SearchSource[]`
  - `capPerGroup(hits: SearchHit[], max?: number): SearchHit[]` (mempertahankan urutan, memotong per grup)
  - `filterByText<T>(rows: T[], raw: string, fields: (row: T) => (string | null | undefined)[]): T[]`
  - `searchUrl(source: 'jobs' | 'alumni', raw: string): string` memberi `/alumni/jobs?q=...` atau `/admin/alumni?q=...` dengan `encodeURIComponent(raw.trim())`.

- [ ] **Step 1: Tulis uji** di `globalSearch.test.ts` dengan ekspektasi ini: `shouldSearch('')`, `shouldSearch('  a ')`, `shouldSearch('   ')` false; `shouldSearch('ab')` true; `normalizeNeedle('  Data   ALUMNI ')` = `'data alumni'`; `matchPages([{to:'/lowongan',label:'Lowongan'},{to:'/pesan',label:'Pesan'}], 'low')` menghasilkan satu hit dengan `to: '/lowongan'`; `sourcesFor`: alumni `tracerCompleted: true` = `['jobs']`, alumni `tracerCompleted: false` = `[]`; employer `companyStatus: 'approved'` = `['employerJobs']`, employer `'pending'` = `[]`; `admin_tracer` `adminScope: 'jurusan'` = `['alumni']`; `admin_tracer` `'universitas'` = `['alumni','companies']`; `super_admin` `adminScope: 'universitas'` = `['alumni','companies']`; semua peran dengan `twoFactorSetupRequired: true` atau `mustChangePassword: true` = `[]`; `capPerGroup` dengan 7 hit satu grup dan 2 hit grup lain menghasilkan 5 + 2 dengan urutan asli; `filterByText([{n:'Budi'},{n:null}], 'bud', r => [r.n])` hanya `Budi`; `searchUrl('alumni','a&b=c')` = `'/admin/alumni?q=a%26b%3Dc'`; `searchUrl('jobs','  web ')` = `'/alumni/jobs?q=web'`.
- [ ] **Step 2: Jalankan** `node --test apps/web/tests/globalSearch.test.ts`. Harapan: GAGAL.
- [ ] **Step 3: Implementasi** semua ekspor di atas.
- [ ] **Step 4: Jalankan** uji. Harapan: LULUS.

### Task 5: Dialog pencarian, hook data, dan tautan dalam

**Files:**
- Create: `apps/web/src/components/search/useGlobalSearch.ts`, `apps/web/src/components/search/SearchPalette.tsx`
- Modify: `apps/web/src/components/AppShell.tsx`, `apps/web/src/pages/admin/AlumniPage.tsx` (nilai awal `filters.q` dari `useSearchParams`), `apps/web/src/pages/admin/CompaniesPage.tsx` (nilai awal `q` dari `?q=` dan filter status awal `semua` bila `?q=` ada; periksa nilai `Filter` yang tersedia)

**Interfaces:**
- Consumes: semua dari Task 4; `navFor` (Task 3); `get<T>(path)` dari `lib/api`; `useAuth()`.
- Produces:
  - `useGlobalSearch(user: MeResponse, raw: string): { query: string; pages: SearchHit[]; sections: { source: SearchSource; group: SearchGroup; status: 'loading' | 'error' | 'ready'; hits: SearchHit[]; retry: () => void }[] }`. Kata kunci ditunda 250 ms; sumber dengan `sourcesFor(user)` kosong tidak membuat query; sumber hanya aktif bila `shouldSearch(raw)`.
  - `SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }): JSX.Element` dan `SearchTrigger({ onOpen }: { onOpen: () => void }): JSX.Element`.
- Pemetaan sumber: `jobs` -> `get('/alumni/jobs?q=...')` menjadi hit `to: /lowongan/${id}`, judul `title`, subjudul `company.name`; `employerJobs` -> filter klien dari `get('/employer/jobs')` (kunci query yang sama dengan `RecruitmentPage`) pada `title`, `to: /rekrutmen/lowongan/${id}`; `alumni` -> `get('/admin/alumni?q=...')` (respons `{ items }`), judul `name`, subjudul `${nim} · ${studyProgram.level} ${studyProgram.name}`, `to: /admin/alumni?q=${encodeURIComponent(nim)}`; `companies` -> filter klien dari `get('/admin/companies')` pada `name`, `industry`, `city`, `to: /admin/perusahaan?q=${encodeURIComponent(name)}`.

- [ ] **Step 1: Implementasi `useGlobalSearch.ts`** sesuai antarmuka (React Query, kunci khusus `['global-search', source, query]`, `staleTime` 30 s, `enabled` hanya bila sumber diizinkan dan `shouldSearch`). `pages` selalu berisi hasil `matchPages(navFor(user) dipipihkan, raw)` bila `shouldSearch(raw)`, dan semua menu bila kata kunci kosong.
- [ ] **Step 2: Implementasi `SearchPalette.tsx`.** `<dialog>` modal seperti `Modal` yang ada (fokus terkurung, Esc menutup, fokus kembali ke pemicu). Input memakai pola combobox ARIA (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`), daftar `role="listbox"` dengan grup berjudul. Panah atas/bawah memindah sorotan melewati semua grup, Enter membuka `to` dengan `useNavigate` lalu menutup, klik juga membuka. Keadaan: memuat per grup ("Mencari lowongan..."), kosong ("Tidak ada hasil untuk 'kata'") hanya bila semua grup selesai dan nol, galat per grup dengan tombol "Coba lagi" (`retry`), petunjuk saat kata kunci kurang dari 2 huruf ("Ketik sedikitnya 2 huruf untuk mencari data"), menu "Halaman" tetap tampil. Maksimal 5 hasil per grup (`capPerGroup`). Di bawah `sm`, dialog layar penuh dengan tombol tutup 44x44.
- [ ] **Step 3: `SearchTrigger`**: di desktop tombol berbentuk kotak pencarian dengan teks "Cari halaman, lowongan, alumni" sesuai peran (teks tidak menjanjikan sumber yang tidak tersedia: daftar nama sumber dibentuk dari `sourcesFor`) dan label pintasan "Ctrl K"; di ponsel tombol ikon 44x44 dengan `aria-label="Cari"`. Tidak ditampilkan bila `twoFactorSetupRequired` atau `mustChangePassword`.
- [ ] **Step 4: Pasang di `AppShell`** (state `searchOpen`, pendengar `keydown` untuk Ctrl/Cmd+K yang `preventDefault`, dibersihkan saat unmount).
- [ ] **Step 5: Tautan dalam**: `AlumniPage` dan `CompaniesPage` membaca `?q=` saat dimuat. Pada `CompaniesPage`, bila `?q=` ada, filter status awal menampilkan semua status.
- [ ] **Step 6: Verifikasi** typecheck dan build lulus. Pemeriksaan perilaku penuh dilakukan di Task 10.

### Task 6: Komponen bersama

**Files:**
- Modify: `apps/web/src/components/ui.tsx`, `apps/web/src/index.css`, tiap pemakaian `brand` bermakna sukses (lihat Step 3)

**Interfaces:**
- Produces: `pillClass(active: boolean): string` diekspor dari `ui.tsx`; `Badge` dan `Notice` tone `success` memakai `success`/`success-soft`.

- [ ] **Step 1: Bentuk tombol.** Pada `variantClass` `primary`, `accent`, `secondary`, `danger` tambah `[.app-theme_&]:rounded-md` agar di dalam shell tidak pil penuh, di luar (publik) tetap seperti sekarang.
- [ ] **Step 2: `pillClass(active)`**: kelas pill untuk tab dan filter (`rounded-full`, aktif `bg-brand-strong text-on-brand`, tidak aktif `text-steel hover:text-ink`). Pakai di `Tabs` `StatisticsPage.tsx` dan filter `RecruitmentPage.tsx` menggantikan kelas `bg-brand-soft text-brand-deep` mereka; semantik ARIA yang ada tidak berubah.
- [ ] **Step 3: Pisahkan oranye dari makna sukses.** `Badge` dan `Notice` tone `success` memakai `bg-success-soft text-success`. Telusuri 68 pemakaian `brand` (`Grep` `brand` di `apps/web/src`), untuk tiap pemakaian putuskan: aksen (biarkan) atau makna selesai/sukses/lulus (ganti ke `success`). Setidaknya `ProgressBar` dan `Legend` di `StatParts.tsx` (segmen "selesai") berpindah ke `success`. Catat daftar keputusan di akhir tugas.
- [ ] **Step 4: `PageHeader`**: di dalam shell judul memakai ukuran sapaan `text-[28px] sm:text-[34px]` lewat varian `[.app-theme_&]:`, eyebrow tetap bila diberikan. Padding judul mengikuti skala ponsel (lebih kecil di bawah `sm`).
- [ ] **Step 5: Verifikasi** typecheck, build, dan `npm run check:contrast` lulus.

### Task 7: Kartu fokus dan grafik

**Files:**
- Modify: `apps/web/src/components/stats/StatParts.tsx`, `apps/web/src/components/stats/Charts.tsx`

**Interfaces:**
- Produces: `CountStat` menerima `variant: 'plain' | 'tile' | 'focus'`. Varian `focus` memakai `bg-brand-strong text-on-brand` untuk angka, label, dan petunjuk (tanpa gradien, tanpa bayangan), dan dipakai paling banyak satu kali per halaman.

- [ ] **Step 1: Varian `focus`** pada `CountStat`. Teks kecil di atas isian memakai `text-on-brand` (kontras sudah diperiksa Task 1). Angka tetap `tabular-nums` dan tetap menghitung naik.
- [ ] **Step 2: `Charts.tsx`**: seri utama memakai `chart-1` (oranye di dalam shell). Baca `TrendChart` lalu ubah batangnya menjadi gaya batang bertangkai (garis tipis vertikal dengan titik bulat di ujung), tanpa garis target. Tooltip, fokus keyboard, `aria-label`, dan `DataTable` yang ada dipertahankan persis. Animasi lebar atau tinggi yang ada tetap menghormati reduced-motion.
- [ ] **Step 3: Verifikasi** typecheck dan build lulus.

### Task 8: Dasbor statistik admin dan beranda alumni

**Files:**
- Modify: `apps/web/src/pages/admin/StatisticsPage.tsx`, `apps/web/src/pages/alumni/HomePage.tsx`

**Interfaces:**
- Consumes: `todayLabel`, `greetingFor` (Task 3); `CountStat variant="focus"` (Task 7); `pillClass` (Task 6); `useAuth()`.

- [ ] **Step 1: `StatisticsPage`**: `PageHeader` dengan `eyebrow={todayLabel(new Date())}`, `title={`${greetingFor(new Date())}, ${user.name}`}`, dan teks bawah yang menjelaskan "Statistik tracer study" beserta cakupan dan tahun seperti sekarang (jangan hilangkan penjelasan cakupan). Kartu "Sudah mengisi" menjadi `variant="focus"` (hapus `tone="brand"` darinya), kartu lain tetap `tile`.
- [ ] **Step 2: `HomePage`**: judul sapaan memakai `greetingFor`. Kartu "lanjutkan mengisi tracer" (cabang `pending`) menjadi kartu fokus oranye (`bg-brand-strong text-on-brand`, tombol "Mulai mengisi" atau "Lanjutkan mengisi" berupa tombol sekunder berlatar panel supaya kontras), dan hanya kartu itu yang oranye di halaman. Cabang selesai tetap memakai `Notice tone="success"` (kini hijau). Ringkasan lamaran tetap kartu biasa.
- [ ] **Step 3: Verifikasi** typecheck dan build lulus.

### Task 9: Papan tahap rekrutmen

**Files:**
- Create: `apps/web/src/pages/employer/stageBoard.ts`, `apps/web/src/pages/employer/StageBoard.tsx`, `apps/web/tests/stageBoard.test.ts`
- Modify: `apps/web/src/pages/employer/RecruitmentPage.tsx`

**Interfaces:**
- Produces: `interface StageColumn<S extends string> { status: S; total: number; jobs: { id: string; title: string; count: number }[] }`; `buildStageBoard<S extends string>(jobs: { id: string; title: string; applicationCounts: Partial<Record<S, number>> }[], stages: readonly S[]): StageColumn<S>[]` (satu kolom per tahap berurutan seperti `stages`; lowongan dengan hitungan 0 atau tidak ada dihilangkan; urut hitungan menurun lalu judul menaik; `total` = jumlah hitungan); `StageBoard({ jobs }: { jobs: EmployerJob[] }): JSX.Element`.

- [ ] **Step 1: Uji** `stageBoard.test.ts`: dua lowongan dengan hitungan berbeda menghasilkan kolom berurutan sesuai `stages` dan `total` benar; lowongan dengan `applicationCounts: {}` tidak muncul di kolom mana pun dan tidak membuat `NaN`; kunci hilang dihitung 0; urutan dalam kolom: hitungan menurun, lalu judul; tahap tanpa pelamar menghasilkan `{ total: 0, jobs: [] }`; daftar lowongan kosong menghasilkan semua kolom kosong.
- [ ] **Step 2: Jalankan.** Harapan: GAGAL. Implementasi `stageBoard.ts` (tanpa impor runtime). Jalankan. Harapan: LULUS.
- [ ] **Step 3: `StageBoard.tsx`**: pakai `buildStageBoard(jobs, funnel)` dengan `funnel` dan `applicationStatusLabel` yang sudah ada di `RecruitmentPage` dan `lib/labels`. Satu kolom per tahap: judul tahap, total (`tabular-nums`), daftar lowongan berupa tautan ke `/rekrutmen/lowongan/${id}` dengan hitungan, dan teks kosong "Belum ada pelamar pada tahap ini". Grid satu kolom di ponsel, dua kolom antara `sm` dan `xl`, empat kolom mulai `xl`. Tautan memiliki tinggi minimal 44 px. Tanpa kartu bayangan.
- [ ] **Step 4: Pasang** di `RecruitmentPage` di antara ringkasan KPI dan filter, hanya bila ada lowongan (cabang `EmptyState` yang ada tetap). Satu KPI ("Lowongan tayang") menjadi `variant="focus"`.
- [ ] **Step 5: Verifikasi** `npm test -w @tracer/web`, typecheck, dan build lulus.

### Task 10: Verifikasi menyeluruh (R-35) dan laporan gerbang antislop

**Files:** tidak ada perubahan kode kecuali perbaikan temuan.

- [ ] **Step 1: Gerbang otomatis**: `npm run check:contrast`, `npm test -w @tracer/web`, `npm run typecheck`, `npm run build -w @tracer/web`, `npm test -w @tracer/api` (memastikan backend tidak rusak). Harapan: semua lulus.
- [ ] **Step 2: Pastikan backend tidak berubah**: `git status --short` dan `git diff --stat` tidak boleh memuat jalur `apps/api` atau `packages/shared`.
- [ ] **Step 3: Jalankan aplikasi** dengan `npm start` (XAMPP MySQL sudah ada). Masuk dengan akun seed (README, sandi dari `SEED_DEMO_PASSWORD` di `apps/api/.env`, jangan dicetak ke obrolan) untuk: alumni `2021550001` (tracer belum selesai) dan `2021570002` (sudah), perusahaan `hr@mitra.contoh.id` dan `pic@pengaju.contoh.id`, admin universitas `admin.tracer@contoh.ac.id`, admin jurusan `admin.informatika@contoh.ac.id`.
- [ ] **Step 4: Klik semua kontrol baru** dan catat hasil per elemen: pencarian (Ctrl K, ikon ponsel, ketik 1 huruf, 2 huruf, hasil kosong, panah/Enter/Esc, hasil tiap sumber per peran, sumber yang tidak diizinkan tidak muncul), toggle tema tiga pilihan (muat ulang mempertahankan "Ikuti sistem"), pill menu (aktif benar, mode ringkas, laci ponsel), tab dan filter statistik/rekrutmen, tautan papan tahap, tombol kartu fokus beranda alumni, tautan dalam `?q=` di Alumni dan Perusahaan.
- [ ] **Step 5: Matriks tampilan**: tiga dasbor di tema gelap dan terang pada lebar 375, 768, 1280. Pastikan nol scroll horizontal, tanpa teks terpotong, hanya satu elemen fokus oranye per halaman, halaman publik dan login tetap biru dan menu masuk ke area masuk tidak membiru, konsol tanpa galat, navigasi hanya dengan keyboard (Tab, Enter, Esc), `prefers-reduced-motion` mematikan gerak.
- [ ] **Step 6: Laporan** ke pemilik: daftar klik per elemen dengan hasilnya, hasil keempat gerbang otomatis, daftar keputusan "brand ke success" dari Task 6, laporan gerbang antislop (empat blok, tiap PASS dengan bukti), dan hal yang tidak bisa diverifikasi bila ada. Jangan klaim LULUS tanpa daftar klik tercatat.
