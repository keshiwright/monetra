# Project Context: Universal Budgeting

Ringkasan kondisi repo per 19 Desember 2026, setelah M2 ramping. Sumber aturan yang mengikat tetap `PRD.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, dan `AGENTS.md`. Kalau isinya berbeda dengan file ini, ikuti dokumen tersebut.

**Status singkat:** fondasi (M0), autentikasi, dan M1 ramping (`users`, `spaces`, `space_members`) sudah ada. Migration M1 sudah diterapkan ke project Supabase production (`monetra`) pada 19 Desember 2026. M2 ramping (wallets dan ledger, tanpa UI) juga sudah ada, dan migration-nya sudah diterapkan ke production pada tanggal yang sama. Semua UI keuangan belum dibuat.

## 1. Tujuan app

Aplikasi budgeting untuk keuangan pribadi, proyek independen, dan ruang bersama (shared space). Pengguna bisa mencatat pemasukan dan pengeluaran, saldo wallet, transfer, budget, dan biaya bersama tanpa membuka data keuangan pribadi yang tidak dibagikan.

- Tahap sekarang: private beta khusus undangan.
- Arah berikutnya: SaaS publik.
- Bentuk akhir: PWA responsif yang bisa di-install, tanpa penulisan atau sinkronisasi offline.

## 2. Stack

### Sudah terpasang

| Bagian | Teknologi |
|---|---|
| Runtime | Node.js 24.22.1, pnpm 11.25.0 |
| Framework | Next.js 16.4.5 (App Router), React 19.3.1 |
| Bahasa | TypeScript 5.9.3 |
| UI | Tailwind CSS 4.3.5, konfigurasi shadcn/ui (belum ada komponen di `src/components`) |
| Auth | Supabase Auth lewat `@supabase/ssr` 0.12.7 dan `@supabase/supabase-js` 2.119.0 |
| Validasi | Zod 4.6.7 |
| Test | Vitest 5.1.0 (unit), Playwright 1.65.0 (e2e) |
| Lint | ESLint 9.39.5 |
| Database | Supabase PostgreSQL, SQL migration di `supabase/migrations`, Supabase CLI 3.7.0, tanpa Prisma |
| Hosting | Vercel, dengan URL produksi `https://monetra-rose.vercel.app` menurut `README.md` |

### Direncanakan, belum terpasang

- Supabase Storage (bucket privat) untuk struk.
- Recharts untuk analytics.
- Manifest dan service worker PWA.

### Environment variable

| Nama | Fungsi |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Origin project Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Key publik dengan awalan `sb_publishable_` |
| `AUTH_APP_ORIGIN` | Opsional, origin tepercaya untuk link recovery |

## 3. Struktur folder `src`

```text
src/
├── proxy.ts                     Refresh session, header Cache-Control dan Referrer-Policy
├── app/
│   ├── layout.tsx               Root layout dan metadata
│   ├── globals.css              Tailwind dan token tema
│   ├── page.tsx                 Landing page (/), juga menerima link email
│   ├── app/page.tsx             Halaman terproteksi (/app), baru berisi tombol sign out
│   └── (auth)/
│       ├── auth-ui.tsx          Komponen form auth bersama
│       ├── email-link.tsx       Pemroses link undangan dan recovery di browser
│       ├── login/page.tsx
│       ├── forgot-password/page.tsx
│       ├── update-password/page.tsx
│       └── auth/
│           ├── callback/page.tsx  Tujuan link email
│           └── confirm/page.tsx   Form kode email manual
├── lib/
│   ├── utils.ts                 Helper class `cn`
│   └── supabase/
│       ├── browser.ts           Client browser anonim, tanpa session tersimpan
│       ├── email-link.ts        Parser dan validator link email
│       └── public-config.ts     Validasi URL dan publishable key
└── server/
    ├── auth/
    │   ├── actions.ts           Sign in, sign out, reset, verifikasi kode, ganti password
    │   ├── config.ts            Konfigurasi dan client Supabase server
    │   ├── email-links.ts       Penyelesaian link undangan dan recovery
    │   ├── inputs.ts            Skema Zod dan allowlist redirect
    │   └── session.ts           Pengecekan user terverifikasi
    └── analytics/ automation/ budgets/ data/ ledger/
        sharing/ transactions/                     Kosong, hanya .gitkeep
    ├── ledger/            Posting, transfer, reversal (pemanggil RPC)
    ├── wallets/           Buat dan arsipkan wallet (pemanggil RPC)
    └── spaces/provision.ts  Provisioning personal space
```

## 4. Skema database Supabase

> Hanya `users`, `spaces`, dan `space_members` yang punya migration (`supabase/migrations/20261219000000_m1_identity_spaces.sql`), sudah diterapkan ke production. Migration M2 (`20261219010000_m2_wallets_ledger.sql`: `wallets`, `financial_transactions`, `ledger_entries`, view `wallet_balances` dan `transaction_history`) juga sudah diterapkan ke production. Untuk ketiga tabel M2, kolom yang berlaku ada di `DATABASE_SCHEMA.md` bagian "As implemented in M2", bukan di tabel rancangan di bawah. Tabel lain masih rancangan.

### Konvensi

- Primary key UUID, timestamp `timestamptz` dalam UTC.
- Uang disimpan sebagai `BIGINT` dalam satuan terkecil, dengan `currency CHAR(3)`.
- Tipe kolom lain umumnya belum ditentukan di rancangan.

### Identitas dan kolaborasi

| Tabel | Kolom | Relasi dan aturan |
|---|---|---|
| `users` | `id` PK, `auth_user_id`, `display_name`, `timezone`, `created_at` | `auth_user_id` unik dan wajib, merujuk identitas di Supabase Auth |
| `spaces` | `id` PK, `kind`, `owner_user_id`, `name`, `created_at` | `owner_user_id` → `users`; `kind`: PERSONAL, SHARED, INDEPENDENT |
| `space_members` | `space_id`, `user_id`, `role`, `joined_at` | PK (`space_id`, `user_id`); → `spaces`, `users`; `role`: OWNER, ADMIN, EDITOR, VIEWER; tepat satu owner aktif per space |
| `space_invitations` | `id` PK, `space_id`, `email_normalized`, `role`, `token_hash`, `expires_at`, `accepted_at`, `revoked_at`, `invited_by` | → `spaces`; `invited_by` → user; `token_hash` unik, token asli tidak disimpan |

### Wallet dan ledger

| Tabel | Kolom | Relasi dan aturan |
|---|---|---|
| `wallets` | `id` PK, `owner_user_id` null, `owner_space_id` null, `name`, `currency`, `archived_at` | → `users` atau `spaces`, tepat satu pemilik; MVP hanya wallet milik user |
| `financial_transactions` | `id` PK, `owner_user_id`, `kind`, `status`, `currency`, `amount_minor`, `effective_at`, `description_private`, `created_by`, `idempotency_key`, `reversal_of_id` null | → `users`; `reversal_of_id` → transaksi asal; `kind`: OPENING, INCOME, EXPENSE, TRANSFER, REVERSAL; `status`: DRAFT, POSTED, REVERSED; amount > 0; unik (`owner_user_id`, `idempotency_key`) |
| `ledger_entries` | `id` PK, `transaction_id`, `wallet_id`, `signed_amount_minor`, `posted_at` | → `financial_transactions`, `wallets`; append-only, tidak boleh nol; total transfer = 0 pada dua wallet berbeda |
| `wallet_balance_snapshots` (opsional) | `wallet_id` PK, `balance_minor`, `last_entry_id`, `updated_at` | Hanya cache; ledger tetap sumber kebenaran |

### Kategori dan budget

| Tabel | Kolom | Relasi dan aturan |
|---|---|---|
| `categories` | `id` PK, `owner_user_id` null, `space_id` null, `name`, `kind` | → `users` atau `spaces`; kepemilikan harus eksplisit |
| `transaction_splits` | `id` PK, `transaction_id`, `category_id`, `amount_minor` | → `financial_transactions`, `categories`; total split = nilai transaksi |
| `budgets` | `id` PK, `space_id`, `parent_id` null, `name`, `type`, `recurrence_unit` null, `period_start`, `period_end`, `limit_minor`, `currency`, `archived_at` | → `spaces`; `parent_id` → `budgets` di space yang sama, maksimal satu level anak; `type`: ONE_TIME, RECURRING |
| `budget_allocations` | `id` PK, `budget_id`, `source_split_id` null, `shared_record_id` null, `amount_minor`, `effective_at` | → `budgets`, lalu tepat satu dari `transaction_splits` atau `shared_records` |

### Sharing

| Tabel | Kolom | Relasi dan aturan |
|---|---|---|
| `shared_records` | `id` PK, `target_space_id`, `source_transaction_id` null, `source_owner_user_id`, `shared_amount_minor`, `effective_at`, `payer_display_snapshot` null, `shared_category_snapshot` null, `description_snapshot` null, `notes_snapshot` null, `receipt_ref_id` null, `wallet_label_snapshot` null, `status`, `created_at` | → `spaces`, `financial_transactions`, `users`; `status`: ACTIVE, ADJUSTED; tidak memberi akses ke transaksi sumber |
| `share_visibility` | `shared_record_id`, `field`, `visible` | PK (`shared_record_id`, `field`); → `shared_records`; `field`: PAYER, CATEGORY, DESCRIPTION, NOTES, RECEIPT, WALLET_LABEL |
| `shared_record_adjustments` | `id` PK, `shared_record_id`, `delta_minor`, `reason`, `actor_user_id`, `created_at` | → `shared_records`, `users`; koreksi yang bisa diaudit |

### Otomasi, file, dan audit

| Tabel | Kolom | Relasi dan aturan |
|---|---|---|
| `recurring_rules` | `id` PK, `owner_user_id`, `wallet_id`, `schedule`, `timezone`, `next_due_at`, `active` | → `users`, `wallets` |
| `recurring_occurrences` | `id` PK, `rule_id`, `occurrence_key`, `due_at`, `status`, `transaction_id` null | → `recurring_rules`, `financial_transactions`; unik (`rule_id`, `occurrence_key`); `status`: PENDING, POSTED, SKIPPED |
| `attachments` | `id` PK, `owner_user_id`, `transaction_id`, `storage_key`, `mime_type`, `byte_size`, `created_at` | → `users`, `financial_transactions`; `storage_key` unik, bucket privat |
| `notifications` | `id` PK, `recipient_user_id`, `kind`, `dedupe_key`, `payload_safe`, `read_at`, `created_at` | → `users`; unik (`recipient_user_id`, `dedupe_key`) |
| `notification_preferences` | `user_id`, `kind`, `channel`, `enabled`, `threshold_percent` null | → `users`; primary key belum ditentukan |
| `audit_events` | `id` PK, `actor_user_id` null, `space_id` null, `action`, `resource_type`, `resource_id`, `metadata_redacted`, `created_at` | → `users`, `spaces`; append-only |
| `import_batches` | `id` PK, `owner_user_id`, `source_hash`, `status`, `created_at` | → `users` |
| `import_rows` | `id` PK, `batch_id`, `row_hash`, `status`, `error_code` | → `import_batches`; preview tidak mem-posting transaksi |

Usulan index ada di `DATABASE_SCHEMA.md`.

### RLS policy

M1: `anon` tidak punya akses; `authenticated` hanya boleh `select`. Policy `users_select_self` (baris sendiri), `space_members_select_own` (membership sendiri), dan `spaces_select_member` (space yang diikuti). Penulisan hanya lewat `ensure_personal_space()` (`security definer`). M2: tiga tabel hanya bisa di-`select` pemiliknya; penulisan lewat RPC. Tabel lain belum punya policy. Arahan arsitektur:

- Browser tidak boleh membaca atau menulis tabel keuangan secara langsung.
- Otorisasi wajib dilakukan di server berdasarkan kepemilikan, keanggotaan space, dan role.
- Otorisasi di aplikasi tidak menggantikan RLS; jalur privileged harus mengotorisasi sendiri.
- RLS dan privilege role database harus diuji terhadap jalur akses yang sebenarnya.

## 5. Fitur yang sudah jadi

- Landing page responsif.
- Login email dan password, serta sign out.
- Undangan beta yang dikirim admin dari dashboard Supabase.
- Lupa password lewat link email dengan PKCE.
- Form kode manual untuk undangan dan recovery.
- Pengaturan dan penggantian password.
- Record `users`, personal space, dan membership OWNER dibuat otomatis saat pertama membuka `/app`.
- Proteksi `/app` dan `/update-password`, hanya untuk user dengan email terverifikasi.
- Refresh session dengan cookie HTTP-only.
- Unit test untuk input auth, link email, konfigurasi, dan landing page, plus test e2e untuk alur auth.

Pada 19 Desember 2026, di Node v26.13.0 (bukan 24.22.1 yang diminta project): lint, typecheck, build, 56 unit test, 16 test e2e, 83 test database, dan test concurrency M1 serta M2 lolos. Login, `/app`, dan satu membership OWNER juga sudah diuji manual dari app lokal ke project production. Jalur user yang login untuk fungsi M2 belum diuji di production.

## 6. Fitur yang masih kosong

| Modul | Yang belum dibuat | Milestone |
|---|---|---|
| `spaces` | Space bersama, daftar anggota, pengelolaan role, undangan (ditunda dari M1) | Setelah M1 |
| `wallets` | UI wallet, rekonsiliasi (ditunda) | Setelah M2 |
| `ledger` | UI transaksi; edit di tempat | M3 |
| `transactions` | Quick add, kategori, split, tag, struk, pencarian | M3 |
| `budgets` | Budget sekali dan berulang, sub-budget, alokasi | M3 |
| `sharing` | Catatan bersama dan pengaturan visibilitas | M3 |
| `analytics` | Dashboard, laporan, forecast, export PDF/XLSX | M4 |
| `automation` | Transaksi berulang, notifikasi, ringkasan bulanan | M5 |
| `data` | Import CSV, export CSV/JSON, backup, hapus akun | M5 |

Di luar modul tersebut, yang juga belum ada: Google OAuth, pendaftaran mandiri, dan PWA (M6). Halaman `/app` belum punya fitur budgeting.

## 7. Keputusan desain penting

### Arsitektur

- Modular monolith dalam satu repo Next.js, tanpa microservice.
- Alur akses data: browser → server Next.js → otorisasi → domain service → Supabase Data API/RPC dengan JWT user (RLS) → PostgreSQL.
- SQL migration menggantikan Prisma (disetujui 19 Desember 2026): RLS berlaku, tanpa password database dan pooler di Vercel. Konsekuensinya logika M2 ditulis sebagai fungsi Postgres.
- Pengerjaan per milestone, masing-masing butuh persetujuan sebelum lanjut.

### Autentikasi (sudah diterapkan)

- Pendaftaran publik dan login Google dimatikan selama private beta. Google OAuth tetap masuk scope produk.
- Session disimpan di cookie HTTP-only. Client browser selalu anonim.
- Halaman terproteksi mengecek user ke Supabase Auth di server, tidak bergantung pada proxy saja.
- Aplikasi hanya menerima publishable key. Secret key dan JWT key lama ditolak.
- Redirect setelah login dibatasi ke `/` dan `/app`.
- Token undangan dihapus dari URL, lalu penerima harus memasukkan email yang cocok.
- Respons lupa password sama untuk semua alamat yang valid, agar keberadaan akun tidak terungkap.

### Keuangan (berlaku saat fitur dibuat)

- Uang memakai integer satuan terkecil, tidak pernah float.
- Ledger append-only. Transaksi yang sudah diposting dikoreksi dengan reversal, tidak diedit atau dihapus.
- Transfer membuat tepat dua pergerakan berlawanan dalam satu transaksi database, dan tidak dihitung sebagai pemasukan atau pengeluaran.
- Alokasi budget dan sharing tidak mengubah saldo wallet.
- Parent dan child budget tidak boleh dihitung ganda.
- Posting dan jadwal berulang harus idempotent.

### Privasi

- Role di space tidak pernah memberi akses ke wallet pribadi.
- Data bersama dibangun dari allowlist field. Jumlah dan tanggal selalu terlihat, field lain opsional.
- ID wallet, saldo, dan riwayat pribadi tidak pernah dibagikan.
- Link struk berumur pendek dan diotorisasi setiap permintaan.

### Di luar scope v1 (usulan PRD)

Sinkronisasi bank, OCR, settlement split bill, wallet dana bersama, sinkronisasi offline, konversi mata uang, forecast machine learning, custom role, dan builder aturan otomasi.

### Dikunci pada 19 Desember 2026

- V1 hanya IDR; kolom `currency` tetap ada dengan constraint IDR. Timezone default Asia/Jakarta.
- Satu pengeluaran hanya bisa dibagikan ke satu space.
- Snapshot sharing tetap disimpan saat visibilitas dicabut, tapi tidak ditampilkan.
- Transfer hanya antar-wallet milik user sendiri; wallet arsip tidak menerima transfer baru.
- Transaksi reversed tetap tampil di laporan, ditandai, nilainya tidak dihitung.

### Dikunci untuk M2

- Logika uang di fungsi Postgres. `amount_minor` adalah rupiah utuh.
- Saldo boleh minus; transaksi bertanggal masa depan ditolak (toleransi 5 menit).
- Wallet arsip menolak semua posting baru; reversal tetap boleh.
- `OPENING` boleh di-reverse, tapi belum ada cara posting saldo awal pengganti.
- Ditunda: rekonsiliasi dan seluruh UI wallet/transaksi.

### Belum diputuskan

- Usulan default: overspend diperbolehkan dengan peringatan tanpa rollover; transaksi berulang menunggu konfirmasi.
- Definisi nilai yang dibagikan dibanding split sumber.
- Masa retensi snapshot dan kebijakan penghapusan akun.
- UX edit di tempat (M3).
- Provider cron, email, dan rate limit.
