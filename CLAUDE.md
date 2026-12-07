# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Aplikasi latihan puzzle catur berbentuk PWA mobile-first. SvelteKit 3 (Svelte 5 runes),
Tailwind CSS v4 murni, `adapter-static`, dan `@vite-pwa/sveltekit` v2.

Repo ini fork dari `../frontend/` yang dipangkas jadi khusus puzzle (sesi latihan dan Puzzle
Rush), untuk dipakai sendiri secara offline. Challenge, mode main, dan Maia sudah dibuang.
Latihan sesi dan Puzzle Rush sudah berjalan tanpa server: katalog, sesi, isi puzzle, dan pool rush
dibaca dari `static/data/`, dan run keduanya disimpan di IndexedDB. Aplikasi sudah sepenuhnya
offline: tanpa login dan tanpa panggilan ke server. Semua puzzle berasal dari dump puzzle Lichess
(CC0); `yarn build-data` membentuk `static/data/` darinya, tanpa repo lain. Rencana lanjutannya:
ekspor/impor data, karena riwayat hanya ada di IndexedDB satu perangkat.

## Bahasa

Teks UI, komentar kode, dan pesan commit memakai Bahasa Indonesia.

## Perintah

Package manager: **yarn 1**.

- `yarn dev`: dev server. **Service worker tidak aktif di dev.**
- `yarn build && yarn preview`: satu-satunya cara menguji PWA (manifest, offline, prompt update).
- `yarn run check`: svelte-check. Pakai `yarn run check`, karena `yarn check` adalah perintah
  bawaan yarn 1 yang memeriksa `node_modules`.
- `yarn lint` / `yarn format`: Prettier + ESLint.
- `yarn test`: Vitest (environment `node`, berkas `src/**/*.{test,spec}.ts`; `*.svelte.test.ts`
  dikecualikan). Satu test: `yarn vitest run src/lib/practice/flow.test.ts -t "<nama>"`.
  `expect.requireAssertions` aktif: test tanpa `expect` gagal. Test yang memakai IndexedDB
  mengimpor `fake-indexeddb/auto` dan membuka database bernama unik per test.
- `yarn generate-pwa-assets`: buat ulang ikon PNG/ICO di `static/` dari `static/icon.svg`.
  Jalankan setiap kali `icon.svg` diganti, lalu commit hasilnya.
- `yarn build-data [--dump <berkas>] [--out <folder>] [--verbose]`: tulis ulang `static/data/` dari
  dump Lichess (bawaan `datasets/lichess_db_puzzle.csv.zst`, atau env `LICHESS_PUZZLE_DUMP`),
  dengan aturan di `scripts/dataset.config.ts`. Butuh Node 24 dan beberapa menit; sidik jari dump
  diperiksa dulu. Commit hasilnya; jangan edit isi `static/data/` dengan tangan. Cara
  mengunduh dump ada di `README.md`.

## Catatan SvelteKit 3

- Alias lib memakai Node subpath imports `#lib/*` (lihat `imports` di `package.json`) dan
  **wajib menyertakan ekstensi**: `#lib/nav.ts`, `#lib/components/AppShell.svelte`.
- `$app/environment` sudah menjadi `$app/env`.
- Konfigurasi Kit ada di `vite.config.ts` (tidak ada `svelte.config.js`). `withPwa()` menggantikan
  `sveltekit()`; opsi Kit adalah argumen pertama, opsi PWA argumen kedua.
- ESLint mewajibkan `resolve()` dari `$app/paths` untuk setiap `href` internal, dan `asset()`
  untuk berkas di `static/`.

## Arsitektur

Semua berjalan di browser: tidak ada `+page.server.ts`, `+server.ts`, atau env privat, dan tidak
ada `load` yang mengambil data.

- **Tanpa gerbang login**: semua halaman terbuka. `+layout.svelte` baru merender halaman sesudah
  `onMount` (HTML prerender-nya kosong) agar state perangkat terbaca lebih dulu, dan di situ
  juga menghapus kunci token lama `chess-coach:auth` dari versi yang memakai server.
- **Tipe dan helper domain** (`src/lib/api/`): bukan klien HTTP lagi. Isinya tipe payload
  (snake_case, bentuk lama dari api) dan fungsi murni per domain (`puzzle.ts`, `practice.ts`,
  `puzzle-rush.ts`), `http.ts` (`ApiError` dan `RequestOptions`), dan `client.ts`, tempat instans
  aplikasi `puzzleApi`, `practiceApi`, dan `puzzleRushApi` dirakit dari implementasi lokal.
- **Data puzzle statis** (`static/data/`): `catalog.json` (sumber untuk kredit, grup, koleksi,
  dan sesi tanpa isi puzzle) dan `sessions/<koleksi>.json` (isi puzzle semua sesi koleksi itu).
  Sumbernya hanya Lichess, jadi koleksi dikenali dari slug-nya saja (`?k=<koleksi>`,
  `?sesi=<koleksi>/<n>`); link lama berprefiks `lichess/` tetap terbaca. Id puzzle tetap
  `lichess:<id>` karena dirujuk riwayat latihan dan rush.
  Bentuk akhirnya disusun `src/lib/puzzle/dataset.ts` (dipanggil lewat `src/lib/build/pipeline.ts`),
  yang menolak data tidak konsisten. `src/lib/puzzle/local.ts` membacanya dengan bentuk respons
  api lama; berkas dimuat sekali lalu disimpan di memori, dan `DATASET_VERSION` harus sama dengan
  versi berkas. Puzzle run dicari di koleksi asal run-nya. Pemuat berkasnya
  (`src/lib/data/files.ts`) dipakai bersama dengan Puzzle Rush.
- **Pool Puzzle Rush** (`static/data/rush.json`): bucket rating beserta puzzle-nya dan langkah
  tangga tiap mode, disusun `src/lib/rush/pool.ts` dengan pemeriksaan bucket, urutan, dan tangga.
- **Pembentuk data** (`src/lib/build/`, hanya dipakai skrip build dan tidak ikut ke aplikasi):
  `scripts/build-data.ts` membaca dump lewat `dump.ts` (frame zstd gaya pzstd dipisah sendiri,
  karena aliran zstd bawaan Node berhenti di frame lompat pertama), lalu `pipeline.ts` memindai
  baris sekali untuk koleksi (`lichess.ts`) dan pool rush (`rush.ts`), membagi sesi
  (`sessions.ts`), dan menyerahkannya ke `buildDataset` dan `buildRushPool`. `plan.ts` memeriksa
  konfigurasi sebelum dump dibaca. `convert.ts` memainkan langkah pertama lawan dengan `chess.js`
  dan menghitung kotak en passant sendiri: chess.js hanya menulisnya bila tangkapannya legal,
  sedangkan data yang sudah ada selalu menulisnya sesudah dorongan dua langkah, dan riwayat
  latihan merujuk puzzle lewat id serta isi sesi, jadi hasil build tidak boleh bergeser tanpa
  sengaja. Mengubah aturan seleksi atau ukuran sesi mengubah isi sesi dan memutus riwayat latihan.
- **IndexedDB** (`src/lib/storage/db.ts`): database `chess-puzzle`, satu-satunya salinan data
  yang dicatat di perangkat. Store `practice_runs` (autoIncrement `id`, index `session`
  `[collection, session_number]` sejak versi 3, dan `status`) menyimpan run beserta puzzle-nya
  tanpa `summary`; store `rush_runs` (versi 2,
  autoIncrement `id`, index unik `client_run_id`) menyimpan run Puzzle Rush yang selesai. Skema hanya berubah lewat
  `DB_VERSION` baru dan cabang `oldVersion < N` baru di `upgrade`; cabang lama tidak diubah.
  Koneksi aplikasi lewat `puzzleDb()`, yang juga meminta `navigator.storage.persist()`.
- **Run latihan** (`src/lib/practice/local.ts`): `createLocalPracticeApi` meniru aturan
  `practice-runs` server (satu run berjalan, jawaban idempoten, run selesai saat tidak ada yang
  `pending`). Perubahan run dilakukan dalam satu transaksi readwrite agar aman di beberapa tab.
  Perhitungannya (summary, riwayat, trend, status per sesi) fungsi murni di `practice/summary.ts`;
  "isi sesi sama" dibandingkan lewat himpunan id puzzle, bukan hash. Galatnya berupa kelas
  (`RunActiveError`, `RunNotRunningError`, `DataNotFoundError`, dst.), bukan `ApiError`.
- **Puzzle Rush** (`src/lib/rush/local.ts`): `createLocalRushApi` meniru `/puzzle-rush/*` server.
  Tangga disusun `rush/ladder.ts` (puzzle yang belum pernah dicoba diacak dengan PRNG ber-seed,
  hasilnya tidak sama dengan buatan server untuk seed yang sama). Run selesai masuk antrean
  localStorage (`rush/outbox.ts`) sebelum run berjalan dihapus, lalu disimpan ke `rush_runs`;
  simpan ulang dengan `client_run_id` dan isi sama tidak dicatat ganda. Run yang ditolak
  (`RushRunRejectedError`) dibuang dari antrean, galat lain disimpan ulang bertahap.
- **Pengambilan data** ada di halaman: `$effect` + `AbortController`, dengan `attempt` counter
  untuk "Coba lagi". Data lokal tidak bisa dibatalkan, jadi `signal.aborted` dipakai untuk
  membuang hasil yang basi.
- **Aturan alur** dipisah dari komponen sebagai fungsi murni teruji di `src/lib/<domain>/`
  (`practice/flow.ts`, `rush/rules.ts`). State bersama berupa kelas rune di `*.svelte.ts`
  (`shell.svelte.ts` via `createContext`, `install.svelte.ts`, `sound.svelte.ts`).
- **Catur**: `chess.js` untuk aturan, `chessground` untuk papan; `src/lib/chess/rules.ts` adaptor
  di antara keduanya, dan `ChessBoard.svelte` hanya menampilkan posisi lalu memanggil `onmove`.
- **localStorage** memakai kunci berprefiks `chess-coach:` yang didefinisikan sebagai konstanta
  `*_KEY` di modul pemiliknya; cek kunci yang ada sebelum menambah yang baru.
- Test hanya mencakup modul `.ts` (fungsi murni, klien API, penyimpanan lokal, auth); komponen dan
  halaman tidak dites.

Profil arsitektur untuk plugin `frontend` ada di `.claude/profile/frontenddev/`, tetapi masih
warisan `../frontend/` dan menyebut fitur yang sudah dibuang; buat ulang lewat `/frontend:profile`.

## PWA

- Manifest didefinisikan di `vite.config.ts`; link-nya ditulis langsung di `src/app.html`.
- `registerType: 'prompt'`: versi baru tidak memuat ulang otomatis.
  `src/lib/components/ReloadPrompt.svelte` mendaftarkan service worker dan menampilkan toast
  "Versi baru tersedia". Komponen itu dimuat dinamis hanya di browser (`+layout.svelte`) karena
  modul `virtual:pwa-register/svelte` tidak boleh ikut prerender.
- Semua halaman di-prerender (`src/routes/+layout.ts`) dan di-precache, begitu juga
  `static/data/` (sekitar 6,5 MB, termasuk pool rush) agar semua koleksi bisa dimainkan offline. Batas per berkas
  dinaikkan ke 5 MB (`maximumFileSizeToCacheInBytes`); berkas yang melewatinya menggagalkan
  build. Rute dinamis (mis. `/puzzle/[id]`) nanti butuh `fallback` di `adapter()` serta opsi
  `kit.adapterFallback` dan `kit.spa` di `withPwa`.
- `magicast` wajib terpasang walau ditandai peer opsional; tanpa itu build `generateSW` gagal.

## Desain mobile-first

- Rancang untuk lebar 360 px. Aplikasi selalu satu kolom sempit (utility `app-column`, maks.
  28rem) di semua ukuran layar, termasuk desktop; jangan menambah layout `md:` multi-kolom.
- Kerangka: `AppShell.svelte` (header brand sticky + tombol keluar) dan `BottomNav.svelte` (nav
  bawah di semua ukuran layar). Daftar menu ada di `src/lib/nav.ts`.
- Halaman mengatur kerangka lewat `useShellChrome()` (`src/lib/shell.svelte.ts`): halaman
  turunan mengganti header brand dengan `TopBar.svelte` (tombol kembali + judul), dan layar
  bermain menyembunyikan bottom nav (mode fokus).
- Papan di layar bermain dibungkus `BoardArea.svelte`, yang mengisi sisa tinggi layar agar
  kontrol di bawah papan selalu terlihat. Induknya harus flex kolom sampai ke `AppShell`.
- Tinggi header dan bottom nav ada di token `--app-header-h` dan `--app-nav-h`
  (`src/routes/layout.css`); pakai token itu untuk offset sticky/fixed, jangan angka tetap.
- Safe area: pakai utility `pt-safe`, `pb-safe`, `px-safe` dari `src/routes/layout.css`. Status
  bar iOS `black-translucent`, jadi elemen paling atas harus memakai `pt-safe`.
- Elemen fixed di bawah layar harus berada di atas bottom nav bila nav tampil:
  `bottom-[calc(var(--app-nav-h)+env(safe-area-inset-bottom)+…)]`.
- Target sentuh minimal 44 px (`min-h-11` / `size-11`).
- Warna hanya lewat token semantik (`bg-surface`, `text-fg`, `text-fg-muted`, `bg-accent`,
  `border-border`, dst.). Mode terang/gelap mengikuti sistem. Jika `--surface` berubah, ubah juga
  `theme-color` di `src/app.html` dan `APP_BACKGROUND` di `vite.config.ts`.
- Pakai `dvh`, bukan `vh`, untuk tinggi berbasis layar.
