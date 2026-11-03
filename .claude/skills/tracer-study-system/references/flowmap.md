# Flowmap Aplikasi

Diagram memakai Mermaid (dapat dirender di GitHub, VS Code dengan ekstensi Mermaid, atau mermaid.live). Kode alur (B1, C2, ...) sama dengan `alur-lengkap.md`.

## Daftar isi
1. Peta besar (overview semua peran)
2. Flowmap per peran (navigasi menu)
3. B1–B4 Impor → akun → aktivasi
4. C2 Gating kuesioner & job portal
5. C3 Broadcast reminder
6. D1–D2 Registrasi & verifikasi perusahaan
7. E1 State lowongan
8. E2–E3 Lamaran & ATS (state machine)
9. E5 Chat realtime (sequence)
10. F2 Riwayat karir
11. G2 Ekspor Kemdiktisaintek

---

## 1. Peta besar

```mermaid
flowchart LR
    subgraph SA[Super Admin]
        SA1[Setup master & settings]
        SA2[Buat Admin Tracer + scope]
        SA3[Template ekspor]
    end
    subgraph AT[Admin Tracer]
        AT1[Impor / sinkron alumni]
        AT2[Generate akun & kirim aktivasi]
        AT3[Buat kuesioner & periode]
        AT4[Monitoring & reminder]
        AT5[Verifikasi perusahaan]
        AT6[Ekspor Kemdiktisaintek]
    end
    subgraph AL[Alumni]
        AL1[Aktivasi & login pertama]
        AL2[Isi kuesioner]
        AL3{Kuesioner selesai?}
        AL4[Job portal terbuka]
        AL5[Lamar loker]
        AL6[Update riwayat karir]
    end
    subgraph EM[Perusahaan]
        EM1[Registrasi]
        EM2[Pasang loker]
        EM3[ATS kelola pelamar]
        EM4[Talent search & undangan]
        EM5[Chat wawancara]
    end

    SA1 --> SA2 --> AT1
    SA3 --> AT1
    AT1 --> AT2 --> AL1 --> AL2 --> AL3
    AT3 --> AL2
    AL3 -- Belum --> AT4 --> AL2
    AL3 -- Ya --> AL4
    AL4 --> AL5
    AL4 --> AL6
    EM1 --> AT5 -- approved --> EM2
    AT5 -- approved --> EM4
    EM2 --> AL5 --> EM3
    EM4 --> EM3
    EM3 -- interview --> EM5
    EM3 -- hired --> AL6
    AL2 --> AL6
    AL6 --> AT6
```

## 2. Flowmap per peran (struktur menu)

```mermaid
flowchart TD
    Login[Login] --> R{Role}
    R -->|super_admin| S[Dasbor Makro]
    S --> S1[Master Data: Jurusan, Skill, Gaji, UMP]
    S --> S2[Pengguna Admin & Scope]
    S --> S4[Template Ekspor & Pesan]
    S --> S5[Settings]
    S --> S6[Audit Log & Kesehatan Sistem]

    R -->|admin_tracer| A[Dasbor Tracer]
    A --> A1[Data Alumni: Impor, Sinkron, Daftar]
    A --> A2[Akun: Generate, Kirim Ulang, Gagal Terkirim]
    A --> A3[Kuesioner & Periode]
    A --> A4[Monitoring & Reminder]
    A --> A5[Verifikasi Perusahaan]
    A --> A6[Laporan & Ekspor]

    R -->|alumni| B{Tracer wajib selesai?}
    B -->|Belum| B0[Halaman Kuesioner<br/>menu lain terkunci kecuali Profil]
    B -->|Ya| B1[Dasbor Alumni]
    B1 --> B2[Cari Loker]
    B1 --> B3[Lamaran Saya]
    B1 --> B4[Undangan & Pesan]
    B1 --> B5[Profil, CV, Riwayat Karir]
    B1 --> B6[Riwayat Kuesioner]

    R -->|employer| E{Status perusahaan}
    E -->|pending / rejected| E0[Profil & Dokumen<br/>banner status / ajukan ulang]
    E -->|approved| E1[Dasbor Employer]
    E1 --> E2[Lowongan]
    E1 --> E3[Pelamar / ATS]
    E1 --> E4[Talent Search]
    E1 --> E5[Pesan]
    E1 --> E6[Profil Perusahaan & Tim]
    E -->|suspended| E7[Halaman suspended<br/>hubungi admin]
```

## 3. Impor → akun → aktivasi (B1–B4)

```mermaid
flowchart TD
    I1[Admin unggah Excel/CSV] --> I2{Header & format valid?}
    I2 -- Tidak --> I2x[Batch failed<br/>tampilkan pesan]
    I2 -- Ya --> I3[Queue: validasi per baris]
    I3 --> I4[Pratinjau: baru / update / error]
    I4 --> I5{Admin konfirmasi?}
    I5 -- Batal --> I5x[Batch cancelled]
    I5 -- Ya --> I6[Upsert alumni by NIM<br/>unduh laporan error]
    I6 --> G1[Admin pilih alumni tanpa akun]
    G1 --> G2[Buat users pending_activation<br/>+ token aktivasi hash]
    G2 --> G3[Queue kirim email / WA]
    G3 --> G4{Terkirim?}
    G4 -- Gagal --> G4x[Daftar Gagal Terkirim<br/>kirim ulang via channel lain]
    G4x --> G3
    G4 -- Ya --> L1[Alumni klik tautan]
    L1 --> L2{Token valid?}
    L2 -- Kedaluwarsa/dicabut --> L2x[Minta tautan baru] --> G2
    L2 -- Valid --> L3[Buat password baru]
    L3 --> L4[Verifikasi email & HP via OTP]
    L4 --> L5[Setujui pemrosesan data pribadi]
    L5 --> L6[users.status = active]
    L6 --> L7{Ada periode tracer wajib belum selesai?}
    L7 -- Ya --> Q[Halaman kuesioner]
    L7 -- Tidak --> D[Dasbor alumni]
```

## 4. Gating kuesioner & job portal (C2)

```mermaid
stateDiagram-v2
    [*] --> belum_mengisi: periode diaktifkan
    belum_mengisi --> sedang_mengisi: autosave pertama
    sedang_mengisi --> sedang_mengisi: autosave
    sedang_mengisi --> selesai: submit valid
    selesai --> sedang_mengisi: admin buka ulang (audit)
    selesai --> [*]
```

```mermaid
flowchart TD
    R[Request alumni ke endpoint job portal] --> M{TracerCompletedGuard}
    M --> P{Ada periode wajib<br/>yang menargetkan angkatan alumni?}
    P -- Tidak --> OK[Lanjut]
    P -- Ya --> S{Respons pernah selesai<br/>submitted_at not null?}
    S -- Ya --> OK
    S -- Tidak --> X[403 TRACER_NOT_COMPLETED<br/>UI arahkan ke kuesioner]
```

```mermaid
flowchart TD
    Q1[Buka kuesioner] --> Q2[Prefill dari karir is_current]
    Q2 --> Q3[Isi per bagian + logika kondisi]
    Q3 --> Q4[Autosave]
    Q4 --> Q3
    Q3 --> Q5[Submit]
    Q5 --> Q6{Periode masih aktif?}
    Q6 -- Tidak --> Q6x[Tolak: periode berakhir]
    Q6 -- Ya --> Q7{Semua wajib yang tampil terjawab?}
    Q7 -- Tidak --> Q7x[Tampilkan daftar yang kurang] --> Q3
    Q7 -- Ya --> Q8[status selesai, jawaban dikunci]
    Q8 --> Q9[Sinkron ke career_entries]
    Q9 --> Q10[Hitung ulang cache IKU]
    Q10 --> Q11[Notifikasi: job portal terbuka]
```

## 5. Broadcast reminder (C3)

```mermaid
flowchart TD
    A[Admin klik Kirim Pengingat] --> B[Pilih periode, target status, channel, template]
    B --> C[Buat reminder_campaigns]
    C --> D[Ambil alumni target dalam scope admin]
    D --> E{Diingatkan < 24 jam<br/>di channel ini?}
    E -- Ya --> E1[Lewati: skipped]
    E -- Tidak --> F{Kontak tersedia?}
    F -- Tidak --> F1[Catat: no_contact]
    F -- Ya --> G[Queue outbound_messages]
    G --> H[BullMQ worker: queue mail / whatsapp]
    H --> I{Status provider}
    I --> I1[sent / delivered]
    I --> I2[failed + error]
    E1 & F1 & I1 & I2 --> J[Rekap kampanye di dasbor]
```

## 6. Registrasi & verifikasi perusahaan (D1–D2)

```mermaid
stateDiagram-v2
    [*] --> unverified_email: daftar akun
    unverified_email --> draft: verifikasi email
    unverified_email --> [*]: 7 hari tanpa verifikasi (dihapus)
    draft --> pending: lengkapi profil + dokumen, submit
    pending --> approved: admin approve
    pending --> rejected: admin reject (alasan wajib)
    rejected --> pending: perbaiki & ajukan ulang
    approved --> suspended: pelanggaran
    suspended --> approved: admin pulihkan
```

Catatan: `unverified_email` & `draft` direpresentasikan oleh `users.email_verified_at` dan kelengkapan profil; kolom `companies.status` hanya menyimpan `draft | pending | approved | rejected | suspended`.

## 7. State lowongan (E1)

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> published: publikasikan
    published --> closed: manual / deadline lewat / kuota terpenuhi / perusahaan suspended
    closed --> published: buka kembali (deadline masih berlaku atau diperpanjang)
    draft --> [*]: hapus draft
```

## 8. Lamaran & ATS (E2–E3)

```mermaid
stateDiagram-v2
    [*] --> applied: alumni melamar / menerima undangan
    applied --> reviewed: employer membuka detail
    applied --> interview
    reviewed --> interview: + jadwal wawancara, chat dibuka
    interview --> hired
    applied --> rejected
    reviewed --> rejected
    interview --> rejected
    applied --> withdrawn: alumni menarik
    reviewed --> withdrawn
    interview --> withdrawn
    hired --> [*]: prompt tambah riwayat karir
    rejected --> [*]
    withdrawn --> [*]
```

```mermaid
flowchart TD
    A[Alumni klik Lamar] --> B{Tracer selesai?}
    B -- Tidak --> B1[403 → kuesioner]
    B -- Ya --> C{Profil minimum lengkap?}
    C -- Tidak --> C1[Arahkan lengkapi CV]
    C -- Ya --> D{Loker published & belum deadline?}
    D -- Tidak --> D1[Tolak: loker ditutup]
    D -- Ya --> E{Sudah pernah melamar?}
    E -- Ya --> E1[Tampilkan lamaran yang ada]
    E -- Tidak --> F{Prodi/IPK memenuhi?}
    F -- Tidak --> F1[Peringatan, boleh lanjut]
    F -- Ya --> G
    F1 --> G[Simpan applied + snapshot CV]
    G --> H[Notifikasi employer]
```

## 9. Chat realtime (E5)

```mermaid
sequenceDiagram
    participant FE as React (pengirim)
    participant GW as NestJS ChatGateway (Socket.IO)
    participant DB as MySQL (Prisma)
    participant Q as BullMQ (Redis)
    participant FE2 as React (penerima)

    FE->>GW: emit "message:send" {conversationId, body}
    GW->>GW: ChatService: peserta percakapan & belum read-only
    GW->>DB: insert conversation_messages
    GW-->>FE: ack {message}
    GW->>FE2: emit "message:new" ke room user:{penerima}
    GW->>Q: job notifications.chat-digest (delay 10 menit)
    FE2->>GW: emit "message:read" {conversationId}
    GW->>DB: update read_at
    GW->>FE: emit "message:read"
    Q-->>Q: saat jalan: jika masih belum dibaca → email ringkasan
    Note over GW: Multi-instance: room disinkronkan via @socket.io/redis-adapter
```

## 10. Riwayat karir (F2)

```mermaid
flowchart TD
    A[Tambah entri karir<br/>manual / kuesioner / hired] --> B[Validasi field per jenis aktivitas]
    B --> C{Ada entri current?}
    C -- Tidak --> F[Simpan sebagai current]
    C -- Ya --> D{start_date baru ≥ start_date current?}
    D -- Ya --> E[Entri lama: is_current=false,<br/>end_date = start baru − 1 hari jika kosong]
    E --> F
    D -- Tidak --> G[Simpan sebagai riwayat<br/>end_date wajib]
    F & G --> H[Hitung ulang cache IKU:<br/>status saat ini, masa tunggu, kesesuaian, pendapatan]
    H --> I[Selesai: timeline diperbarui]
```

## 11. Ekspor Kemdiktisaintek (G2)

```mermaid
flowchart TD
    A[Admin pilih periode, prodi, versi template] --> B[Buat export_jobs status queued]
    B --> C[Queue: ambil respons selesai + karir current]
    C --> D[Petakan kolom via kemdikti_export_mappings]
    D --> E{Ada baris dengan field wajib kosong?}
    E -- Ya --> E1[Tetap ekspor + sheet 'Peringatan' berisi daftar NIM]
    E -- Tidak --> F
    E1 --> F[Tulis xlsx/csv ke disk privat]
    F --> G[status completed, notifikasi admin]
    G --> H[Unduh via signed URL, berlaku 7 hari]
```
