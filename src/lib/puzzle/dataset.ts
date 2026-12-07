// Format data puzzle versi 2 (satu berkas sesi per koleksi), yang masih dibaca aplikasi lewat
// `local.ts`. `yarn build-data` kini menulis format per band (`band-dataset.ts`, versi 3); modul ini
// dihapus begitu pemuat aplikasi membaca format itu. `DATASET_VERSION` masih dipakai pool Puzzle
// Rush, jadi `rush.json` tetap versi 2 sampai saat itu.

import type { DataSource, PuzzleGroup, SessionPuzzle } from '#lib/api/puzzle.ts';

/** Versi format berkas yang dibaca aplikasi; naikkan bila bentuknya berubah. */
export const DATASET_VERSION = 2;

/** Path berkas katalog, relatif terhadap `static/data/`. */
export const CATALOG_PATH = 'catalog.json';

/** Path berkas sesi sebuah koleksi, relatif terhadap `static/data/`. */
export function collectionPath(collection: string): string {
	return `sessions/${encodeURIComponent(collection)}.json`;
}

export interface CatalogSession {
	number: number;
	count: number;
	/** Tidak ada bila salah satu puzzle sesi tidak punya rating. */
	rating_min?: number;
	rating_max?: number;
}

export interface CatalogCollection {
	collection: string;
	name: string;
	/** Path slug grup, dipisah `.`. */
	group: string;
	total: number;
	sessions: CatalogSession[];
}

/** `static/data/catalog.json` versi 2. */
export interface CatalogFile {
	version: number;
	source: DataSource;
	/** Pohon grup dalam urutan tampil. */
	groups: PuzzleGroup[];
	/** Hanya koleksi yang punya sesi, dalam urutan manifest. */
	collections: CatalogCollection[];
}

/** `static/data/sessions/<collection>.json`. */
export interface CollectionFile {
	version: number;
	collection: string;
	/** Indeks ke-i adalah sesi nomor i + 1, puzzle dalam urutan main. */
	sessions: SessionPuzzle[][];
}
