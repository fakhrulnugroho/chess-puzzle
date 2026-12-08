import { asset } from '$app/paths';
import { createBandStore } from '#lib/data/bands.ts';
import { createDataFiles } from '#lib/data/files.ts';
import { createLocalMaiaGamesApi } from '#lib/maia/games.ts';
import { createLocalPracticeApi } from '#lib/practice/local.ts';
import { createLocalPuzzleApi } from '#lib/puzzle/local.ts';
import { createLocalRankedApi } from '#lib/ranked/local.ts';
import { createLocalRushApi } from '#lib/rush/local.ts';
import { RUSH_POOL_PATH, type RushPoolFile } from '#lib/rush/pool.ts';
import { puzzleDb } from '#lib/storage/db.ts';

// Instans API untuk aplikasi; hanya dipanggil dari browser, bukan saat prerender.

// Tipe `asset` hanya menerima nama berkas static yang diketahui; path data dibentuk saat berjalan.
const dataUrl = (path: string) => asset(`data/${path}` as Parameters<typeof asset>[0]);

/** Berkas `static/data/`, dimuat sekali dan dipakai bersama katalog latihan dan Puzzle Rush. */
const dataFiles = createDataFiles({
	fetch: (input, init) => fetch(input, init),
	url: dataUrl
});

/** Berkas band, disimpan di Cache API perangkat agar band yang pernah dibuka bisa dimainkan offline. */
const bandStore = createBandStore({
	fetch: (input, init) => fetch(input, init),
	url: dataUrl,
	caches: typeof caches === 'undefined' ? undefined : caches
});

/**
 * Run latihan di IndexedDB perangkat. `getStats` katalog sesi membaca run ini, jadi keduanya
 * dirakit bersama; `getSession` dipanggil lewat fungsi karena `puzzleApi` dibuat sesudahnya.
 */
export const practiceApi = createLocalPracticeApi({
	db: puzzleDb,
	getSession: (ref) => puzzleApi.getSession(ref)
});

/** Katalog, sesi, dan puzzle dari `static/data/`, dengan status latihan dari `practiceApi`. */
export const puzzleApi = createLocalPuzzleApi({
	files: dataFiles,
	bands: bandStore,
	getStats: () => practiceApi.getStats()
});

/** Puzzle Rush: tangga dari `static/data/rush.json`, run selesai di IndexedDB. */
export const puzzleRushApi = createLocalRushApi({
	db: puzzleDb,
	loadPool: () => dataFiles.load<RushPoolFile>(RUSH_POOL_PATH)
});

/** Ranked melawan Maia: tahap dan game-nya di IndexedDB. */
export const rankedApi = createLocalRankedApi({ db: puzzleDb });

/** Riwayat main bebas melawan Maia: partai yang selesai beserta PGN-nya, di IndexedDB. */
export const maiaGamesApi = createLocalMaiaGamesApi({ db: puzzleDb });
