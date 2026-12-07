# visual.md

Sumber: `src/routes/layout.css` (CSS variable di `:root`, dipetakan lewat `@theme inline`). Mode terang/gelap mengikuti `prefers-color-scheme`.

- **Color Palette Tokens** (terang / gelap):
  - `bg-surface` — `--surface` `#fafafa` / `#09090b`
  - `bg-surface-raised` — `--surface-raised` `#ffffff` / `#18181b`
  - `border-border` — `--border` `#e4e4e7` / `#27272a`
  - `text-fg` — `--fg` `#18181b` / `#f4f4f5`
  - `text-fg-muted` — `--fg-muted` `#71717a` / `#a1a1aa`
  - `bg-accent` — `--accent` `#d97706` / `#f59e0b`
  - `text-accent-fg` — `--accent-fg` `#ffffff` / `#18181b`
  - `bg-accent-soft` — `--accent-soft` `#fef3c7` / `rgb(245 158 11 / 0.15)`
  - `bg-board-light` — `--board-light` `#f0d9b5` / `#d8c3a0`
  - `bg-board-dark` — `--board-dark` `#b58863` / `#9a7352`
  - Semantik success/danger/warning: tidak terdeteksi sebagai token.
  - Sinkron wajib: `--surface` ↔ `theme-color` di `src/app.html` (`#fafafa`/`#09090b`) ↔ `APP_BACKGROUND` (`#09090b`) di `vite.config.ts`.
- **Typography**: font default Tailwind (`font-sans`), `font-mono` hanya di `src/routes/lab/maia/+page.svelte`. Tidak ada font kustom.
- **Spacing & Radius**: skala bawaan Tailwind v4 (tanpa override). Pola umum: kartu/tombol `rounded-xl`, target sentuh `min-h-11`/`size-11`, dialog `w-[min(100%-2rem,20rem)] rounded-xl … backdrop:bg-black/40`.
- **Layout tokens**: `--app-header-h: 3.5rem`, `--app-nav-h: 4rem`; utility `app-column` (lebar penuh, maks. `28rem`, tengah), `app-chrome` (non-seleksi), `pt-safe`/`pb-safe`/`px-safe` (safe-area inset).
- **Platform**: mobile-first lebar 360 px, selalu satu kolom (tanpa layout `md:` multi-kolom); bottom nav di semua ukuran; status bar iOS `black-translucent` → elemen teratas `pt-safe`; elemen fixed di atas bottom nav pakai `bottom-[calc(var(--app-nav-h)+env(safe-area-inset-bottom)+…)]`; tinggi layar pakai `dvh`; `overscroll-behavior: none`, `touch-action: manipulation`.
