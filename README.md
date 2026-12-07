# Chess Puzzle

Aplikasi latihan puzzle catur yang berjalan sepenuhnya di browser dan bisa dipakai offline (PWA).
Dua mode: sesi latihan per koleksi (pembukaan, middlegame, endgame) dan Puzzle Rush. Hasil
latihan disimpan di IndexedDB perangkat; tidak ada server dan tidak ada akun.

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

`static/data/` dibentuk `yarn build-data` dari dump Lichess. Perlu dijalankan hanya bila dump atau
aturan seleksi berubah:

1. Unduh `lichess_db_puzzle.csv.zst` dari <https://database.lichess.org/#puzzles> dan simpan di
   `datasets/` (folder itu diabaikan git). Dump lain bisa ditunjuk dengan `--dump <berkas>` atau
   env `LICHESS_PUZZLE_DUMP`.
2. Jalankan `yarn build-data`. Sidik jari dump diperiksa lebih dulu terhadap `lichess.sha256` di
   `scripts/dataset.config.ts`; prosesnya beberapa menit dan mencetak laporan seleksi.
3. Periksa diff `static/data/` lalu commit.

Dump yang dipakai sekarang: versi unduhan **2026-12-01**, sha256
`7b0d235fa40cfd7fdb7df1fec56a96b3b6ee1496b32ed2eb05be90d0ebf94253`. Dump Lichess tidak punya
nomor versi, jadi yang dicatat adalah tanggal unduh dan sidik jarinya. Memakai dump yang lebih
baru berarti mengubah `version` dan `sha256` di konfigurasi, dan hasilnya akan berbeda.

Aturan seleksi (rentang rating, level, opening, jatah per koleksi, ukuran sesi, dan pool Puzzle
Rush) semuanya ada di `scripts/dataset.config.ts`. Hasil latihan merujuk puzzle lewat id dan sesi
lewat nomornya, jadi mengubah aturan yang memengaruhi isi sesi memutus riwayat latihan yang sudah
tercatat.

## Lisensi data

Puzzle © para kontributor Lichess, CC0 1.0 (domain publik). Atribusi tidak diwajibkan; aplikasi
tetap mencantumkan sumbernya di daftar koleksi.
