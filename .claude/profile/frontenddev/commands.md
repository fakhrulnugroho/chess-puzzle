# commands.md

Baseline dijalankan 2026-12-05 di commit `3b1f591`.

| Perintah Terminal | Status Baseline Aktual | Error Pre-existing / Catatan | Cakupan yang TIDAK Diperiksa |
|---|---|---|---|
| `yarn run check` (`svelte-kit sync && svelte-check --tsconfig ./tsconfig.json`) | `OK (0 errors)` | 0 warnings, 5 dtk. Jangan `yarn check` (perintah bawaan yarn 1). | `tsc --noEmit` saja tidak memeriksa `.svelte` — dilarang menggantinya; tipe `./$types` butuh `svelte-kit sync` lebih dulu |
| `yarn lint` (`prettier --check . && eslint .`) | `OK (0 errors)` | 14 dtk | Tidak memeriksa tipe; aturan reaktivitas Svelte 5 (`state_referenced_locally`) datang dari compiler, bukan ESLint |
| `yarn test` (`vitest run`) | `OK (349 passing)` | 23 berkas test, 0 failed, 5 dtk | Vitest men-transpile tanpa typecheck; environment `node`, tanpa test komponen — hydration/SSR tidak tertangkap |
| `yarn build` (`vite build`, adapter-static + PWA) | `OK` | 8 dtk; 3 baris peringatan opsi workbox yang akan dihapus di major berikutnya (bukan galat) | Tidak memverifikasi service worker/offline (butuh `yarn preview`); tidak memverifikasi `PUBLIC_API_BASE_URL` di target deploy |

- `test-single`: `yarn vitest run <berkas> -t "<nama>"`
- `typecheck-per-brief`: `ya — svelte-check 5 dtk` (dinaikkan dari nilai adapter `tidak`; durasi terukur di bawah ~15 dtk)
- `format`: `yarn prettier --write --ignore-unknown`

**Standar test.** Vitest 5 (`vite.config.ts` → `test.projects` `server`, environment `node`, `expect.requireAssertions: true`), include `src/**/*.{test,spec}.{js,ts}` kecuali `*.svelte.{test,spec}.*`. Berkas `*.test.ts` bersebelahan dengan modulnya di `src/lib/**`. Yang diuji: fungsi murni domain (`chess/`, `maia/`, `practice/`, `challenge/`), klien API dengan `fetch` palsu (`src/lib/api/*.test.ts`), auth token/guard, nav, install. **Tidak diuji**: komponen `.svelte`, halaman `+page.svelte` (orkestrasi `$effect` dan state layar), kelas rune `.svelte.ts`, Web Worker Maia, service worker/PWA; tidak ada `@testing-library/svelte`, Playwright, atau MSW.
