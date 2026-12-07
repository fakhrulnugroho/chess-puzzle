# layer-adoption.md

```
[ Presentation ] ──► [ Controller ]
                          ├───► [ View-Model ] (DTO -> UI Props)
                          └───► [ API layer ] (query / mutation / load)
                                     └───► [ HTTP Service & DTO ]
```

Kondisi nyata repo: `+page.svelte` memegang state layar, memanggil klien API di `$effect`, dan memakai tipe payload langsung; aturan alur dipisah ke fungsi murni teruji di `src/lib/<domain>/flow.ts`.

| Layer | Penamaan | Tingkat adopsi | Bukti |
|---|---|---|---|
| **Controller** | `create*Controller()` di `*.controller.svelte.ts` | 0 dari 6 layar berdata (belum diadopsi). Peran dipegang `<script>` `+page.svelte`; aturan keputusan dipisah ke fungsi murni (`decideStart`, `resumeAction`). Kelas rune non-layar ada (`MaiaModel`, `PuzzleLoader`, `ResultOutbox`). | `src/lib/practice/flow.ts#decideStart` |
| **View-Model** | `to*UI()` + `interface *UI` | Parsial, tanpa konvensi `to*UI`: 2 transformasi payload → bentuk tampilan. Sisanya payload dipakai apa adanya di template. | `src/lib/practice/history.ts#buildHistoryView`, `src/lib/api/puzzle.ts#groupSessionCatalog` |
| **API layer** | `$effect` + `AbortController` + `attempt` counter di halaman | 100% layar berdata (4 halaman muat + `masuk`, `challenge/main` mutasi); tanpa query library, tanpa `load`, tanpa cache/invalidasi | `src/routes/puzzle/+page.svelte#<script>` |
| **HTTP Service Layer** | factory `create<Domain>Api(options)` di `src/lib/api/<domain>.ts`, instans di `client.ts` | 100% (4 domain: auth, puzzle, practice, maia-challenge); murni — tanpa `goto`/toast | `src/lib/api/practice.ts#createPracticeApi` |
| **DTO Isolation** | interface payload (snake_case, tanpa sufiks `DTO`) satu berkas dengan service-nya | DTO terkumpul di `src/lib/api/`, **tidak** terisolasi dari presentasi (lihat `drift.md`) | `src/lib/api/practice.ts#PracticeRun` |

Tidak ada aspek terbelah tanpa mayoritas: state (rune), styling (Tailwind token), form (`$state` lokal), dan pengambilan data (`$effect` di halaman) masing-masing seragam. Arah kode baru yang disepakati user di wawancara profil: Controller `*.controller.svelte.ts` + View-Model `to*UI()`; pola lama dicatat di `drift.md`.

**Aturan arsitektur**
- Klien API dibuat sebagai factory yang menerima `ApiOptions` (`baseUrl`, `fetch?`, `getToken?`) agar teruji dengan `fetch` palsu; instans aplikasi hanya di `src/lib/api/client.ts`.
- Aturan keputusan dan transformasi ditulis sebagai fungsi murni di `src/lib/<domain>/*.ts` dengan test bersebelahan.
- 401 dari API → `clearToken()` lalu `goto(loginHref(resolve('/masuk'), page.url), { replace: true })`.
- 409 konflik membawa id di body error: `activeRunIdFromConflict`, `activeChallengeIdFromConflict`, `inProgressGameFromConflict`.

**Persisted state & storage.** Storage engine: `localStorage` (prefiks kunci `chess-coach:`) dan Cache Storage (file model Maia). Registered keys:
- `chess-coach:auth` — `src/lib/auth/token.ts#AUTH_TOKEN_KEY` (`{ token, expiresAt }`)
- `chess-coach:maia-game` — `src/lib/chess/saved-game.ts#SAVED_GAME_KEY`
- `chess-coach:maia-challenge-game` — `src/lib/challenge/saved.ts#CHALLENGE_GAME_KEY`
- `chess-coach:install-card-dismissed` — `src/lib/install.ts#INSTALL_DISMISSED_KEY`
- Cache Storage: nama di `src/lib/maia/config.ts` (`MODEL_CACHE_NAME`, dipakai `src/lib/maia/client.ts`) dan cache workbox `ort-wasm` (`vite.config.ts`)

**Shared HTTP client.** Fetch wrapper `src/lib/api/http.ts#createRequester`: header `Accept`/`Content-Type` JSON, `Authorization: Bearer` dari `getToken()` yang dibaca ulang tiap permintaan, non-2xx → `ApiError(status, message, body)` dengan pesan dari `body.error`, gagal jaringan → `ApiError(0, …)`, pembatalan diteruskan apa adanya. Tanpa refresh token. Base URL dari `PUBLIC_API_BASE_URL` (`$app/env/public`, dideklarasikan di `src/env.ts#variables`, ditanam saat build). Pesan error ke pengguna lewat `src/lib/api/puzzle.ts#errorMessage`.
