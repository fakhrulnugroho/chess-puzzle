# drift.md

- Klien API diimpor dan dipanggil langsung di `$effect`/handler komponen presentasi (7 berkas) → Controller `create*Controller()` di `*.controller.svelte.ts` yang memanggil klien API · deteksi `from '#lib/api/client\.ts' @ src/**/*.svelte` · bukti `src/routes/puzzle/+page.svelte#<script>`
- Tipe payload API diimpor langsung di `.svelte` (9 berkas) → View-Model `to*UI()` + `interface *UI`, komponen hanya menerima `*UI` · deteksi `from '#lib/api/(puzzle|practice|maia-challenge|auth)\.ts' @ src/**/*.svelte` · bukti `src/lib/components/ActiveRunCard.svelte#<script>`
- `function toLogin()` (penanganan 401) disalin per halaman (5 berkas) → satu helper bersama yang dipakai Controller · deteksi `function toLogin @ src/routes/**/+page.svelte` · bukti `src/routes/puzzle/+page.svelte#toLogin`
- `localStorage.getItem`/`setItem` langsung di halaman (1 berkas) → helper load/store per kunci di `src/lib/<domain>/` seperti `loadChallengeGame`/`storeChallengeGame` · deteksi `localStorage\. @ src/routes/**/+page.svelte` · bukti `src/routes/main/+page.svelte#readSaved`
