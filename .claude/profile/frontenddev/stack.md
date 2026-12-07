# stack.md

- **Platform**: SvelteKit (PWA mobile-first, seluruh halaman di-prerender statis lewat `@sveltejs/adapter-static`; tanpa server runtime)
- **Framework Version**: SvelteKit `^3.2.0` (terpasang 3.4.1), Svelte `^5.57.3` (terpasang 5.60.2, **runes dipaksa** lewat `compilerOptions.runes` di `vite.config.ts`), Vite `^8.3.8` (terpasang 8.4.1)
- **Language**: TypeScript `^6.0.3` (Compiler: `extends: $app/tsconfig`, `strict: true`, `types: ["$app/types", "node"]`) — bukti `tsconfig.json`
- **Path Aliases**: Node subpath imports `#lib` → `src/lib/index.js`, `#lib/*` → `src/lib/*` (field `imports` di `package.json`), **wajib menyertakan ekstensi** (`#lib/api/client.ts`, `#lib/components/AppShell.svelte`). `$lib` tidak dipakai di kode.
- **Modul `$app` SvelteKit 3**: `$app/env` (bukan `$app/environment`), `$app/env/public` untuk env publik, `$app/state`, `$app/paths` (`resolve()`, `asset()`), `$app/navigation`, `$app/types`
- **Env**: `src/env.ts#variables` (`defineEnvVars` dari `@sveltejs/kit/env`) — satu variabel `PUBLIC_API_BASE_URL` (public, static, ditanam saat build; default `http://localhost:8080/api/v1`)
- **Package Manager**: yarn 1 (Lockfile: `yarn.lock`; `.npmrc` `engine-strict=true`)
- **Router**: SvelteKit file-system (`src/routes/**/+page.svelte`); gerbang login di `src/routes/+layout.ts#load`
- **State Management**: rune `$state` — state halaman lokal di `<script>` `+page.svelte`; state bersama sebagai kelas rune di modul `.svelte.ts` (`src/lib/shell.svelte.ts#ShellChrome` via `createContext`, `src/lib/install.svelte.ts#install` singleton, `src/lib/maia/model.svelte.ts#MaiaModel`); `SvelteSet` dari `svelte/reactivity`. Tidak ada `svelte/store`.
- **Query Layer**: tidak ada query library dan tidak ada `load` pengambil data. Data diambil di browser lewat `$effect` + `AbortController` di `+page.svelte` yang memanggil klien `#lib/api/client.ts`.
- **Styling Engine**: Tailwind CSS v4 (`tailwindcss ^4.3.5` via `@tailwindcss/vite`), token di `src/routes/layout.css` (`@theme inline`); `prettier-plugin-tailwindcss` mengurutkan kelas
- **UI Component Library**: Custom UI (`src/lib/components/`), ikon `@lucide/svelte`
- **Domain catur**: `chess.js` (aturan), `chessground` (papan), `onnxruntime-web` (engine Maia di Web Worker `src/lib/maia/maia.worker.ts`)
- **PWA**: `@vite-pwa/sveltekit` v2 (`withPwa()` menggantikan `sveltekit()` di `vite.config.ts`), `registerType: 'prompt'`, `@vite-pwa/assets-generator`; `magicast` wajib terpasang
- **Form & validasi**: tidak ada library; state form `$state` lokal + validator murni (`src/lib/api/maia-challenge.ts#validateChallengeRequest`)
- **Lint/format**: ESLint 10 flat config (`typescript-eslint` `recommendedTypeChecked`, `eslint-plugin-svelte`), Prettier 3 (tab, single quote, `printWidth: 100`, `trailingComma: none`)
