# Chess Puzzle

Aplikasi latihan puzzle catur yang berjalan sepenuhnya di browser dan bisa dipakai offline (PWA).
Dua mode: sesi latihan per koleksi (pembukaan, middlegame, endgame) dan Puzzle Rush. Hasil
latihan disimpan di IndexedDB perangkat; tidak ada server dan tidak ada akun.

Sesi latihan dikelompokkan per band rating selebar 200, dari 400–599 sampai 2800–2999. Di aplikasi
band disebut level dan dinamai menurut bidak tingkatnya: Pion (400–799), Kuda (800–1199), Gajah
(1200–1599), Benteng (1600–1999), Menteri (2000–2399), dan Raja (2400 ke atas), mis. `Gajah 1200`.
Puzzle tiap band ada di berkas sendiri yang diunduh saat band itu dipilih (atau lewat halaman
Level, `/puzzle/level`), lalu disimpan di perangkat. Puzzle Rush dan daftar koleksi tersedia
offline sejak aplikasi pertama dibuka; sesi latihan tersedia offline untuk band yang sudah diunduh.

SvelteKit 3 (Svelte 5), Tailwind CSS 4, `chess.js` untuk aturan, `chessground` untuk papan.

## Menjalankan

Butuh Node 24 dan yarn 1.

```sh
yarn install
yarn dev       # dev server (service worker tidak aktif di dev)
yarn build && yarn preview   # satu-satunya cara menguji PWA dan mode offline
yarn test      # Vitest
yarn run check # svelte-check
yarn lint
```

## Data puzzle

Semua puzzle berasal dari [database puzzle Lichess](https://database.lichess.org/#puzzles), yang
dirilis di bawah lisensi **CC0 1.0**. Hasil seleksinya di-commit di `static/data/`, jadi untuk
menjalankan atau membangun aplikasi tidak perlu mengunduh apa pun.

`static/data/` berisi `catalog.json` (band, grup, dan koleksi), `bands/<band>.<hash>.json` (sesi
latihan satu band), dan `rush.json` (pool Puzzle Rush). Folder itu dibentuk `yarn build-data` dari
dump Lichess, dan perlu dijalankan hanya bila dump atau aturan seleksi berubah:

1. Unduh `lichess_db_puzzle.csv.zst` dari <https://database.lichess.org/#puzzles> dan simpan di
   `datasets/` dengan nama itu (folder itu diabaikan git). Dump di tempat lain bisa ditunjuk dengan
   `--dump <berkas>` atau env `LICHESS_PUZZLE_DUMP`.
2. Jalankan `yarn build-data`. Sidik jari dump diperiksa lebih dulu terhadap `lichess.sha256` di
   `scripts/dataset.config.ts`; prosesnya beberapa menit dan mencetak laporan seleksi.
3. Periksa diff `static/data/` lalu commit.

`yarn build-data --report-only` hanya mencetak stok puzzle per koleksi dan band, untuk menentukan
jatah per band; tidak ada berkas yang ditulis.

Dump yang dipakai sekarang: versi unduhan **2026-12-07**, sha256
`5ca83388981ff2f480ebc2e18f532bef820ec89312ec0583cd5c19a9d52ef12a`. Dump Lichess tidak punya
nomor versi, jadi yang dicatat adalah tanggal unduh dan sidik jarinya. Memakai dump yang lebih
baru berarti mengubah `version` dan `sha256` di konfigurasi, dan hasilnya akan berbeda.

Aturan seleksi (band rating, filter kualitas, opening, jatah per koleksi dan band, ukuran sesi, dan
pool Puzzle Rush) semuanya ada di `scripts/dataset.config.ts`. Sesi dikenali dari koleksi, band, dan
nomornya, dan hasil latihan merujuk puzzle lewat id, jadi mengubah aturan yang memengaruhi isi sesi
atau batas band memutus riwayat latihan yang sudah tercatat. Isi puzzle ikut disalin ke tiap run,
jadi latihan yang berjalan dan riwayatnya tetap bisa dibuka.

## Lisensi data

Puzzle © para kontributor Lichess, CC0 1.0 (domain publik). Atribusi tidak diwajibkan; aplikasi
tetap mencantumkan sumbernya di daftar koleksi.
