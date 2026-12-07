# surface-map.md

| Surface Domain | Pola & Engine Runtime | Lokasi / Path Kanonik | Penanda Pengenal Kode | Bukti |
|---|---|---|---|---|
| **Routing & Navigation** | SvelteKit file-system, prerender statis | `src/routes/**/+page.svelte`, `src/lib/nav.ts` | `+page.svelte`, `goto(`, `resolve('/…')`, `page.url.searchParams` | `src/routes/+layout.svelte` |
| **Auth Guard** | `load` universal yang hanya jalan di browser | `src/routes/+layout.ts`, `src/lib/auth/guard.ts` | `export const load`, `redirect(307`, `isLoginRoute(`, `loginHref(` | `src/routes/+layout.ts#load` |
| **Shell Chrome** | kelas rune + `createContext` | `src/lib/shell.svelte.ts`, `src/lib/components/AppShell.svelte` | `useShellChrome(`, `setShellChrome(` | `src/lib/shell.svelte.ts#useShellChrome` |
| **Global State** | kelas rune `$state` di `.svelte.ts` | `src/lib/*.svelte.ts`, `src/lib/maia/model.svelte.ts` | `$state(`, `export const install = new` | `src/lib/install.svelte.ts#install` |
| **Data Fetching & Cache** | `$effect` + `AbortController` di halaman; tanpa cache | `src/routes/**/+page.svelte` | `$effect(`, `new AbortController()`, `let attempt = $state(0)` | `src/routes/puzzle/+page.svelte#<script>` |
| **Query Key Factories** | tidak terdeteksi (tanpa query library) | — | — | tidak terdeteksi |
| **HTTP Service & Payload Types** | factory `create*Api(options)` | `src/lib/api/<domain>.ts` | `export function create\w+Api`, `request<` | `src/lib/api/practice.ts#createPracticeApi` |
| **Shared HTTP Client** | fetch wrapper | `src/lib/api/http.ts`, `src/lib/api/client.ts` | `createRequester(`, `ApiError`, `puzzleApi`, `practiceApi`, `maiaChallengeApi`, `authApi` | `src/lib/api/http.ts#createRequester` |
| **UI & Theme Primitives** | Tailwind v4 + token CSS variable | `src/routes/layout.css`, `src/lib/components/` | `bg-surface`, `text-fg-muted`, `bg-accent`, `app-column`, `pt-safe` | `src/routes/layout.css` |
| **Form & Validation** | `$state` lokal + validator murni | `src/lib/components/ChallengeForm.svelte`, `src/routes/masuk/+page.svelte` | `validate\w+Request(` | `src/lib/api/maia-challenge.ts#validateChallengeRequest` |
| **Storage & Session** | `localStorage` (kunci prefiks `chess-coach:`), Cache Storage untuk model | `src/lib/auth/token.ts`, `src/lib/challenge/saved.ts`, `src/lib/chess/saved-game.ts`, `src/lib/install.ts` | `_KEY = 'chess-coach:`, `localStorage.`, `caches.open(` | `src/lib/auth/token.ts#AUTH_TOKEN_KEY` |
| **PWA / Service Worker** | `@vite-pwa/sveltekit` prompt | `vite.config.ts`, `src/lib/components/ReloadPrompt.svelte` | `withPwa(`, `virtual:pwa-register/svelte` | `src/lib/components/ReloadPrompt.svelte` |
| **Web Worker (engine)** | ES module worker + onnxruntime-web | `src/lib/maia/` | `maia.worker.ts`, `protocol.ts` | `src/lib/maia/maia.worker.ts` |
| **Framework Boundary** | prerender statis, tanpa server; env publik saja | `src/env.ts`, `src/routes/+layout.ts` | `$app/env/public`, `browser` dari `$app/env`, `export const prerender` | `src/env.ts#variables` |
