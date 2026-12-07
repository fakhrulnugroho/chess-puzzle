# structure.md

- **Source Root**: `src/`
- **Workspace**: Single App (satu `package.json`, tanpa workspace). Repo berdiri sendiri.
- **Features Path**: tidak ada `src/lib/features/`. Kode dikelompokkan per domain langsung di `src/lib/<domain>/`:
  - `src/lib/api/`: klien HTTP + tipe payload per domain (`puzzle.ts`, `practice.ts`, `maia-challenge.ts`, `auth.ts`), inti transport `http.ts`, instans aplikasi `client.ts`
  - `src/lib/auth/`: token localStorage (`token.ts`) dan aturan gerbang login (`guard.ts`)
  - `src/lib/practice/`: aturan alur practice run (`flow.ts`), view riwayat (`history.ts`), prefetch puzzle (`loader.ts#PuzzleLoader`), antrean kirim hasil (`outbox.ts#ResultOutbox`)
  - `src/lib/challenge/`: aturan alur Maia challenge (`flow.ts`), simpan game lokal (`saved.ts`)
  - `src/lib/chess/`: adaptor `chess.js` → papan (`rules.ts`), jam (`clock.ts`), material, puzzle, partai tersimpan
  - `src/lib/maia/`: engine Maia (encode/decode, worker, protokol, model `model.svelte.ts`, waktu berpikir)
  - Layer controller (`*.controller.svelte.ts`), view-model (`*.vm.ts`), `dto/`, `services/` **tidak ada**; peran itu dipegang `+page.svelte` dan `src/lib/api/*.ts` (lihat `layer-adoption.md`).
- **Shared Components**: `src/lib/components/` (flat) — kerangka `AppShell.svelte`, `BottomNav.svelte`, `TopBar.svelte`, `BoardArea.svelte`, `ReloadPrompt.svelte`; domain `ChessBoard.svelte`, `PuzzlePlayer.svelte`, `MaiaGame.svelte`, `ChallengeForm.svelte`, dll.
- **Route Definitions**: `src/routes/` — `/` (beranda), `/masuk` (login, satu-satunya rute publik), `/puzzle`, `/puzzle/latihan` (`?sesi=`), `/puzzle/riwayat`, `/main` (lawan Maia), `/challenge`, `/challenge/main`, `/lab/maia`. Tanpa rute dinamis `[param]`; parameter lewat query string. `+layout.ts` (`prerender = true`, gerbang login), `+layout.svelte` (AppShell, ReloadPrompt).
- **Shared Utilities & Libs**: `src/lib/nav.ts` (menu bottom nav), `src/lib/shell.svelte.ts` (`useShellChrome`), `src/lib/install.ts` + `install.svelte.ts`, `src/env.ts`
- **Static & PWA**: `static/` (ikon dari `static/icon.svg`), `src/app.html` (shell, `theme-color`, link manifest), `pwa-assets.config.ts`
- **Test**: `*.test.ts` bersebelahan dengan modul di `src/lib/**`
