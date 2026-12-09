# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Skaq+: aplikasi latihan puzzle catur berbentuk PWA mobile-first. SvelteKit 3 (Svelte 5 runes),
Tailwind CSS v4 murni, `adapter-static`, dan `@vite-pwa/sveltekit` v2.

Repo ini fork dari `../frontend/` yang dipangkas jadi khusus puzzle (sesi latihan dan Puzzle
Rush), untuk dipakai sendiri secara offline, ditambah main melawan Maia (`/main`), bebas maupun
Ranked (`/main/ranked`). Challenge dan halaman `/lab/maia` sudah dibuang. Latihan sesi dan Puzzle Rush sudah berjalan tanpa server: katalog, sesi, isi puzzle, dan pool rush
dibaca dari `static/data/`, dan run keduanya disimpan di IndexedDB. Tanpa login dan tanpa panggilan
ke server. Aplikasinya untuk semua tingkat: sesi latihan dikelompokkan per band rating selebar 200
(400–599 sampai 2800–2999), dan pengguna memilih band-nya. Katalog dan Puzzle Rush tersedia offline
sejak pertama dibuka; sesi latihan hanya untuk band yang sudah diunduh ke perangkat. Semua puzzle
berasal dari dump puzzle Lichess (CC0); `yarn build-data` membentuk `static/data/` darinya, tanpa
repo lain. Rencana lanjutannya: ekspor/impor data, karena riwayat hanya ada di IndexedDB satu
perangkat.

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
- `yarn build-data [--dump <berkas>] [--out <folder>] [--verbose] [--report-only]`: tulis ulang
  `static/data/` dari dump Lichess (bawaan `datasets/lichess_db_puzzle.csv.zst`, atau env
  `LICHESS_PUZZLE_DUMP`), dengan aturan di `scripts/dataset.config.ts`. Butuh Node 24 dan beberapa
  menit; sidik jari dump diperiksa dulu terhadap `lichess.sha256`. Commit hasilnya; jangan edit isi
  `static/data/` dengan tangan. `--report-only` hanya mencetak stok puzzle per koleksi dan band
  (untuk menentukan jatah per band) tanpa menulis berkas. Cara mengunduh dump ada di `README.md`.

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
  `onMount` (HTML prerender-nya kosong) agar state perangkat terbaca lebih dulu.
- **Tipe dan helper domain** (`src/lib/api/`): bukan klien HTTP lagi. Isinya tipe payload
  (snake_case, bentuk lama dari api) dan fungsi murni per domain (`puzzle.ts`, `practice.ts`,
  `puzzle-rush.ts`, `ranked.ts`), `http.ts` (`ApiError` dan `RequestOptions`), dan `client.ts`,
  tempat instans aplikasi `puzzleApi`, `practiceApi`, `puzzleRushApi`, dan `rankedApi` dirakit dari
  implementasi lokal.
- **Data puzzle statis** (`static/data/`, format versi 3): `catalog.json` (sumber, grup, daftar
  band beserta nama berkas, ukuran, dan jumlah puzzle, serta koleksi beserta jumlah sesi per band)
  dan `bands/<band>.<hash8>.json` (semua sesi satu band, per koleksi; nama berkas memuat hash isinya).
  Sesi dikenali dari koleksi, band (batas bawah rating), dan nomornya: `?k=<koleksi>` dan
  `?sesi=<koleksi>/<band>/<n>`; link lama tanpa band tidak terbaca lagi. Id puzzle tetap
  `lichess:<id>` karena dirujuk riwayat latihan dan rush. Satu `DATASET_VERSION` berlaku untuk
  semua berkas data, termasuk `rush.json`.
  Bentuk akhirnya disusun `src/lib/puzzle/band-dataset.ts` (dipanggil lewat
  `src/lib/build/pipeline.ts`), yang menolak data tidak konsisten. `src/lib/puzzle/local.ts`
  membacanya dengan bentuk respons api lama: katalog lewat `src/lib/data/files.ts` (dimuat sekali,
  dipakai bersama Puzzle Rush), berkas band lewat `src/lib/data/bands.ts`. Berkas band diambil saat
  pertama dibutuhkan lalu disimpan di Cache API (`skaq-bands`), dan sekali per sesi aplikasi
  berkas yang tidak lagi disebut katalog dibuang (`prune`). Band pilihan pengguna disimpan di
  localStorage (`skaq:band`) lewat `src/lib/puzzle/band.ts`, yang juga memuat nama tingkat
  band dan ringkasannya; halaman `/puzzle/band` memilih, mengunduh, dan menghapus band.
- **Pool Puzzle Rush** (`static/data/rush.json`): bucket rating beserta puzzle-nya dan langkah
  tangga tiap mode, disusun `src/lib/rush/pool.ts` dengan pemeriksaan bucket, urutan, dan tangga.
- **Pembentuk data** (`src/lib/build/`, hanya dipakai skrip build dan tidak ikut ke aplikasi):
  `scripts/build-data.ts` membaca dump lewat `dump.ts` (frame zstd gaya pzstd dipisah sendiri,
  karena aliran zstd bawaan Node berhenti di frame lompat pertama), lalu `pipeline.ts` memindai
  baris sekali untuk koleksi per band (`lichess.ts`, kandidat tiap jatah dibatasi buffer
  `TopRows`) dan pool rush (`rush.ts`), membagi sesi tiap koleksi per band (`sessions.ts`), dan
  menyerahkannya ke `buildBandDataset` dan `buildRushPool`. `plan.ts` memeriksa konfigurasi
  sebelum dump dibaca dan membagi band (`planBands`, `bandOf`); `stock.ts` dan `report.ts` membentuk
  laporan `--report-only`. `convert.ts` memainkan langkah pertama lawan dengan `chess.js`
  dan menghitung kotak en passant sendiri: chess.js hanya menulisnya bila tangkapannya legal,
  sedangkan data yang sudah ada selalu menulisnya sesudah dorongan dua langkah, dan riwayat
  latihan merujuk puzzle lewat id serta isi sesi, jadi hasil build tidak boleh bergeser tanpa
  sengaja. Mengubah aturan seleksi atau ukuran sesi mengubah isi sesi dan memutus riwayat latihan.
- **IndexedDB** (`src/lib/storage/db.ts`): database `skaq` versi 6, satu-satunya salinan
  data yang dicatat di perangkat. Store `practice_band_runs` (versi 4, autoIncrement `id`, index
  `session` `[collection, band, session_number]` dan `status`) menyimpan run latihan beserta
  puzzle-nya tanpa `summary`; tiap puzzle run membawa salinan isinya (`content`: fen, langkah,
  alternatif, rating) sejak run dimulai. Store `practice_runs` (versi 1–3, sesi tanpa band) tidak
  dibaca lagi: run lama dibuang saat data pindah ke band, dan store itu hanya dihapus pada upgrade
  dari versi 3, karena cabang versi 3 masih menelusurinya secara asinkron. Store `rush_runs`
  (versi 2, autoIncrement `id`, index unik `client_run_id`) menyimpan run Puzzle Rush yang selesai.
  Store `ranked_challenges` (versi 5, autoIncrement `id`, index `status` dan `stage`) menyimpan
  tahap Ranked beserta game-nya (`games[]` di dalam record). Store `maia_games` (versi 6,
  autoIncrement `id`, index unik `client_game_id`) menyimpan partai main bebas yang selesai.
  Skema hanya berubah lewat `DB_VERSION` baru dan cabang `oldVersion < N` baru di `upgrade`; cabang
  lama tidak diubah. Koneksi aplikasi lewat `puzzleDb()`, yang juga meminta
  `navigator.storage.persist()`.
- **Run latihan** (`src/lib/practice/local.ts`): `createLocalPracticeApi` meniru aturan
  `practice-runs` server (satu run berjalan, jawaban idempoten, run selesai saat tidak ada yang
  `pending`). Perubahan run dilakukan dalam satu transaksi readwrite agar aman di beberapa tab.
  Perhitungannya (summary, riwayat, trend, status per sesi) fungsi murni di `practice/summary.ts`;
  "isi sesi sama" dibandingkan lewat himpunan id puzzle, bukan hash. Memulai run butuh berkas band,
  tetapi sesudahnya tidak: layar latihan memuat puzzle dari salinan di run
  (`practice/loader.ts`, `runPuzzleSource`; berkas band hanya untuk run tanpa salinan), dan riwayat
  memakai daftar puzzle run terbaru bila isi sesi tidak bisa dimuat (`current_from: 'run'`).
  Galatnya berupa kelas (`RunActiveError`, `RunNotRunningError`, `DataNotFoundError`, dst.), bukan
  `ApiError`.
- **Puzzle Rush** (`src/lib/rush/local.ts`): `createLocalRushApi` meniru `/puzzle-rush/*` server.
  Tangga disusun `rush/ladder.ts` (puzzle yang belum pernah dicoba diacak dengan PRNG ber-seed,
  hasilnya tidak sama dengan buatan server untuk seed yang sama). Run selesai masuk antrean
  localStorage (`rush/outbox.ts`) sebelum run berjalan dihapus, lalu disimpan ke `rush_runs`;
  simpan ulang dengan `client_run_id` dan isi sama tidak dicatat ganda. Run yang ditolak
  (`RushRunRejectedError`) dibuang dari antrean, galat lain disimpan ulang bertahap.
- **Lawan Maia** (`/main`, `src/lib/maia/`): model Maia-3 23M fp16 (ONNX, ±46 MB, URL Hugging
  Face dikunci ke satu commit di `maia/config.ts`) dijalankan `onnxruntime-web` satu thread di
  worker (`maia.worker.ts`, dibungkus `MaiaClient` di `client.ts`). Model baru diunduh sesudah
  pengguna menekan "Unduh Maia" (`model.svelte.ts`), lalu disimpan di Cache API `maia-models`.
  `encode.ts`/`decode.ts` mengubah FEN ke tensor dan logit ke peluang langkah legal; `play.ts`
  (level Elo, kesulitan main bebas, sampling top-p/temperature) dan `think-time.ts` (lama
  berpikir mirip manusia, mode panik) fungsi murni teruji; `debug.ts` mencetak keputusan Maia ke
  console hanya saat dev. Main bebas hanya menawarkan tiga kesulitan (`DIFFICULTIES`: Mudah 1000,
  Sedang 1500, Sulit 2000; `MaiaSetup.svelte`); Elo tertentu lewat Ranked. Partai tersimpan tetap
  menyimpan Elo, jadi partai lama dengan Elo lain masih bisa dilanjutkan.
  Layar bermainnya `MaiaGame.svelte`; partai yang berjalan disimpan di localStorage
  `skaq:maia-game` (`chess/saved-game.ts`, versi 5, dipulihkan dengan memainkan ulang
  langkahnya; `id` acak partai dan `startedAt` sejak versi 5). Kode ini salinan dari `../frontend/`
  tanpa bagian challenge dan tanpa Maia menyerah (`resign.ts`); prop opsional `ended` di
  `MaiaGame` dipakai Ranked. Partai main bebas yang selesai di papan atau karena waktu (`onover`)
  dicatat ke `maia_games` lewat `maia/games.ts` (`maiaGamesApi`), idempoten per `client_game_id`
  (`GameState.id`); partai yang ditinggal sebelum selesai tidak dicatat. Riwayatnya di
  `/main/riwayat` (link dari layar persiapan `/main`).
- **PGN** (`src/lib/chess/pgn.ts`, `buildPgn`): dibentuk dari langkah UCI dengan tag
  Event/Date/White/Black/Result/Elo/TimeControl/Termination (tanggal UTC, pemain bernama
  `Pemain`) dan komentar `[%clk]` dari lama tiap ply untuk partai berjam. PGN disimpan di record
  saat partai dicatat: `maia_games.pgn` dan `RankedGame.pgn` (diisi `rate()`); game Ranked yang
  dinilai sebelum itu dibentuk saat dibaca (`ranked/pgn.ts`, `storedRankedPgn`). Hasil dan cara
  berakhir partai dihitung `chess/ending.ts` (`gameEnding`) untuk kedua mode. Tombol
  `CopyPgnButton.svelte` menyalinnya di layar akhir main bebas, layar akhir Ranked, dan kedua
  halaman riwayat.
- **Putar ulang** (`src/lib/chess/replay.ts`, `GameReplay.svelte`): partai dengan PGN tersimpan
  diputar ulang maju/mundur di papan yang hanya dilihat, tanpa engine atau analisis. `parseReplay`
  membaca PGN dengan chess.js lalu menyiapkan posisi tiap ply sekaligus. Halamannya
  `/main/riwayat/partai?id=<id>` (id `maia_games`) dan `/main/ranked/riwayat/game?c=<id>&g=<n>`
  (id tahap dan nomor game), dibuka dari tombol putar ulang di halaman riwayat masing-masing;
  layar ini memakai mode fokus (bottom nav disembunyikan). `MoveStrip` menerima
  `current`/`onselect` untuk replay.
- **Ranked** (`/main/ranked`, `src/lib/ranked/`): Maia challenge dari api; rating tanpa analisis
  engine (analisis hanya untuk review, lihat **Review Stockfish**).
  Enam tahap Pion sampai Raja (`stages.ts`, nama dari `bandTier`; 600→800, 800→1200, …,
  2400→2600) terbuka berurutan: tahap berikutnya baru bisa dimulai sesudah tahap sebelumnya lolos
  (target tercapai), dan tahap yang lolos tidak dimainkan lagi. Rating tetap `fixed-10` (menang
  +10, kalah −10, remis 0; `rating.ts`), tidak pernah di bawah rating awal tahap; level Maia
  dibulatkan dari rating (`maiaEloFor`) dan warna dari `pickColor`, keduanya mengikuti api. Jam
  wajib preset, dipilih saat tahap dimulai. `createLocalRankedApi` (`local.ts`): satu tahap aktif,
  satu game berjalan, game dicatat `in_progress` sebelum langkah pertama lalu langsung `rated`
  saat finish (idempoten untuk hasil yang sama, `GameConflictError` untuk hasil lain), tahap yang
  diakhiri (`abandon`) mencatat game berjalan sebagai kalah dan bisa dimulai lagi dari awal.
  Galatnya turunan `RankedError` dengan pesan untuk pengguna. Partai yang berjalan disimpan di
  localStorage `skaq:ranked-game` (`saved.ts`) beserta `pendingFinish`; game berjalan tanpa
  partai di perangkat harus dicatat kalah (`abandoned`) sebelum game berikutnya (`flow.ts`,
  `resumeAction`).
- **Review Stockfish** (khusus Ranked; `src/lib/engine/`, `src/lib/analysis/`): sesudah game
  `rated`, `ReviewPanel.svelte` menganalisis partai dengan Stockfish 19 lite single di worker
  (`engine/worker.ts`, blob bootstrap seperti di `../frontend/`). `engine/analyzer.ts` mencari tiap
  posisi berurutan dengan `go nodes ANALYSIS_NODES` (200k), satu thread, `ucinewgame` dan hash
  dibersihkan tiap posisi, `position startpos moves …` agar repetisi terbaca; skor yang dipakai
  skor terakhir sebelum `bestmove`, termasuk skor batas (`uci.ts`), dan posisi akhir mat atau
  remis mati tidak dicari engine. Hasilnya `GameAnalysis` (`evals` sudut putih dan `best` per
  posisi) disimpan lewat `rankedApi.saveAnalysis` di `RankedGame.analysis` (field opsional, tanpa
  `DB_VERSION` baru; tidak menimpa yang sudah ada, boleh untuk tahap yang sudah berakhir). Metrik
  (akurasi, blunder/mistake/inaccuracy) dihitung dari `evals` saat dibaca oleh
  `analysis/metrics.ts`, port `api/internal/analysis/metrics.go` (`lichess-v2`; test memakai vektor
  yang sama). Analisis berjalan otomatis di layar hasil game dan tidak memblokir rating atau
  "Game berikutnya"; panel menghentikan worker saat game berikutnya dimulai atau layar ditutup.
  Game lama atau yang analisisnya terputus dianalisis dari tombol di halaman putar ulang, yang
  juga memberi penanda langkah di `MoveStrip` dan panah langkah terbaik di papan. Mengubah
  `ANALYSIS_NODES`, engine, atau rumus metrik berarti mengubah `ANALYSIS_VERSION`.
- **Pengambilan data** ada di halaman: `$effect` + `AbortController`, dengan `attempt` counter
  untuk "Coba lagi". Data lokal tidak bisa dibatalkan, jadi `signal.aborted` dipakai untuk
  membuang hasil yang basi.
- **Aturan alur** dipisah dari komponen sebagai fungsi murni teruji di `src/lib/<domain>/`
  (`practice/flow.ts`, `rush/rules.ts`, `ranked/flow.ts`). State bersama berupa kelas rune di `*.svelte.ts`
  (`shell.svelte.ts` via `createContext`, `install.svelte.ts`, `sound.svelte.ts`).
- **Catur**: `chess.js` untuk aturan, `chessground` untuk papan; `src/lib/chess/rules.ts` adaptor
  di antara keduanya, dan `ChessBoard.svelte` hanya menampilkan posisi lalu memanggil `onmove`.
- **localStorage** memakai kunci berprefiks `skaq:` yang didefinisikan sebagai konstanta
  `*_KEY` di modul pemiliknya; cek kunci yang ada sebelum menambah yang baru. Prefiks itu wajib:
  reset data hanya menghapus kunci berprefiks `skaq:`.
- **Reset data** (`src/lib/storage/reset.ts`, dipanggil dari `/pengaturan`): mengosongkan semua
  store IndexedDB dalam satu transaksi (database tidak dihapus karena koneksi bersama masih
  terbuka), menghapus cache `skaq-bands` dan `maia-models`, dan menghapus kunci
  localStorage berprefiks `skaq:`. Precache service worker dan cache runtime `ort-wasm`
  tidak disentuh. Sesudahnya halaman dimuat ulang penuh,
  karena beberapa modul menyimpan salinan data di memori. Penyimpanan baru di luar ketiga tempat
  itu harus ditambahkan ke reset.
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
- Semua halaman di-prerender (`src/routes/+layout.ts`) dan di-precache, begitu juga berkas di akar
  `static/data/`: `catalog.json` dan `rush.json` (sekitar 1,3 MB). Berkas band (`data/bands/`,
  0,1–0,8 MB per band, sekitar 7 MB semuanya) sengaja tidak di-precache; berkas itu diunduh per
  band dan disimpan di Cache API oleh `src/lib/data/bands.ts`, jadi `globPatterns` jangan diubah
  kembali ke `client/data/**`. Batas per berkas dinaikkan ke 5 MB
  (`maximumFileSizeToCacheInBytes`); berkas yang melewatinya menggagalkan build. Rute dinamis (mis. `/puzzle/[id]`) nanti butuh `fallback` di `adapter()` serta opsi
  `kit.adapterFallback` dan `kit.spa` di `withPwa`.
- Runtime onnxruntime (`.wasm`, ±15 MB) tidak di-precache: `runtimeCaching` menyimpannya ke cache
  `ort-wasm` saat pertama diunduh. Worker dibundel sebagai ES module (`worker: { format: 'es' }`).
- Wasm Stockfish (±1,8 MB) juga runtime cache, ke `stockfish-wasm`; aturannya wajib didaftarkan
  sebelum aturan `ort-wasm`, yang mencocokkan semua `.wasm` lain dan bisa menggusurnya. Skrip
  engine-nya (`.js`) ikut precache. Review baru jalan offline sesudah wasm dimuat sekali.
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
