// Penyusun akhir data puzzle statis di `static/data/` dari koleksi, isi set, dan sesi yang dipilih
// `src/lib/build/`. Dipakai lewat `scripts/build-data.ts`; fungsinya murni agar bisa dites. Ia
// menolak data yang tidak konsisten (jumlah tidak cocok, id ganda, sesi tidak urut), jadi kesalahan
// pemilih puzzle tertangkap sebelum berkas ditulis.

import type { DataSource, PuzzleGroup, SessionPuzzle } from '#lib/api/puzzle.ts';

/** Versi format berkas di `static/data/`; naikkan bila bentuknya berubah. */
export const DATASET_VERSION = 2;

/** Path berkas katalog, relatif terhadap `static/data/`. */
export const CATALOG_PATH = 'catalog.json';

/** Path berkas sesi sebuah koleksi, relatif terhadap `static/data/`. */
export function collectionPath(collection: string): string {
	return `sessions/${encodeURIComponent(collection)}.json`;
}

// --- Masukan: koleksi hasil seleksi, isi set, dan sesi ---

export interface RawSet {
	slug: string;
	name: string;
	count: number;
	/** Kunci isi set di `DatasetInput.readSet`. */
	file: string;
}

export interface RawCollection {
	slug: string;
	name: string;
	group: string;
	sets: RawSet[];
}

/** Hasil seleksi: pohon grup katalog dan koleksi dalam urutan tampil. */
export interface RawManifest {
	groups: PuzzleGroup[];
	collections: RawCollection[];
}

/** Satu puzzle hasil konversi. */
export interface RawPuzzle {
	id: string;
	fen: string;
	moves: string[];
	alternatives?: { ply: number; moves: string[] }[];
	difficulty?: number;
	rating?: number;
}

/** Pembagian puzzle satu koleksi ke sesi, menurut id dan set asal. */
export interface RawSessionFile {
	collection: string;
	total: number;
	sessions: { number: number; puzzles: { id: string; set: string }[] }[];
}

export interface DatasetInput {
	source: DataSource;
	manifest: RawManifest;
	/** Isi set menurut `file` di manifest. */
	readSet: (file: string) => RawPuzzle[];
	sessions: RawSessionFile[];
}

// --- Keluaran: format `static/data/` ---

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

/** `static/data/catalog.json`. */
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

export interface Dataset {
	catalog: CatalogFile;
	collections: CollectionFile[];
}

const GROUP_SEP = '.';
const MAX_GROUP_DEPTH = 2;

/** Path semua grup; galat bila pohonnya tidak sah. */
function groupPaths(groups: PuzzleGroup[]): Set<string> {
	if (groups.length === 0) throw new Error('tidak ada grup');
	const paths = new Set<string>();
	const walk = (parent: string, list: PuzzleGroup[], depth: number) => {
		for (const group of list) {
			const path = parent ? `${parent}${GROUP_SEP}${group.slug}` : group.slug;
			if (!group.slug || group.slug.includes(GROUP_SEP)) {
				throw new Error(`grup "${path}": slug "${group.slug}" tidak sah`);
			}
			if (!group.name) throw new Error(`grup "${path}": tanpa nama`);
			if (paths.has(path)) throw new Error(`grup "${path}" tercantum dua kali`);
			const children = group.children ?? [];
			if (children.length > 0 && depth === MAX_GROUP_DEPTH) {
				throw new Error(`grup "${path}": lebih dalam dari ${MAX_GROUP_DEPTH} tingkat`);
			}
			paths.add(path);
			walk(path, children, depth + 1);
		}
	};
	walk('', groups, 1);
	return paths;
}

/** Salinan puzzle untuk berkas sesi: field kosong atau nol dibuang. */
function toSessionPuzzle(puzzle: RawPuzzle, set: string): SessionPuzzle {
	const out: SessionPuzzle = { id: puzzle.id, fen: puzzle.fen, moves: puzzle.moves, set };
	if (puzzle.alternatives?.length) out.alternatives = puzzle.alternatives;
	if (puzzle.difficulty) out.difficulty = puzzle.difficulty;
	if (puzzle.rating) out.rating = puzzle.rating;
	return out;
}

function ratingRange(puzzles: SessionPuzzle[]): Pick<CatalogSession, 'rating_min' | 'rating_max'> {
	let min = Infinity;
	let max = -Infinity;
	for (const { rating } of puzzles) {
		if (!rating) return {};
		min = Math.min(min, rating);
		max = Math.max(max, rating);
	}
	return puzzles.length > 0 ? { rating_min: min, rating_max: max } : {};
}

interface LoadedCollection {
	collection: RawCollection;
	/** Slug set → (id → puzzle). */
	sets: Map<string, Map<string, RawPuzzle>>;
}

/**
 * Membentuk katalog dan berkas sesi per koleksi. Galat bila data tidak konsisten, misalnya jumlah
 * set tidak sama dengan manifest, sesi tidak bernomor urut dari 1, atau puzzle sesi tidak ada di
 * set yang disebutnya.
 */
export function buildDataset(input: DatasetInput): Dataset {
	const { manifest } = input;
	const groups = groupPaths(manifest.groups ?? []);
	const collections = new Map<string, LoadedCollection>();

	for (const collection of manifest.collections) {
		const where = `koleksi ${collection.slug}`;
		if (collections.has(collection.slug)) throw new Error(`${where}: tercantum dua kali`);
		if (!groups.has(collection.group)) {
			throw new Error(`${where}: grup "${collection.group}" tidak dikenal`);
		}
		const sets = new Map<string, Map<string, RawPuzzle>>();
		for (const set of collection.sets) {
			const at = `set ${collection.slug}/${set.slug}`;
			if (sets.has(set.slug)) throw new Error(`${at}: tercantum dua kali`);
			const puzzles = input.readSet(set.file);
			if (puzzles.length !== set.count) {
				throw new Error(`${at}: manifest ${set.count} puzzle, berkas ${puzzles.length}`);
			}
			const byId = new Map<string, RawPuzzle>();
			for (const puzzle of puzzles) {
				if (!puzzle.id || !puzzle.fen || !puzzle.moves?.length) {
					throw new Error(`${at}: puzzle tanpa id, fen, atau moves`);
				}
				if (byId.has(puzzle.id)) throw new Error(`${at}: puzzle "${puzzle.id}" ganda`);
				byId.set(puzzle.id, puzzle);
			}
			sets.set(set.slug, byId);
		}
		collections.set(collection.slug, { collection, sets });
	}

	const built = new Map<string, { entry: CatalogCollection; file: CollectionFile }>();
	for (const raw of input.sessions) {
		const where = `sesi ${raw.collection}`;
		const loaded = collections.get(raw.collection);
		if (!loaded) throw new Error(`${where}: koleksi tidak ada di manifest`);
		if (built.has(raw.collection)) throw new Error(`${where}: tercantum dua kali`);
		if (raw.sessions.length === 0) throw new Error(`${where}: tidak ada sesi`);

		const entry: CatalogCollection = {
			collection: raw.collection,
			name: loaded.collection.name,
			group: loaded.collection.group,
			total: 0,
			sessions: []
		};
		const file: CollectionFile = {
			version: DATASET_VERSION,
			collection: raw.collection,
			sessions: []
		};
		const seen = new Map<string, number>();
		raw.sessions.forEach((session, index) => {
			if (session.number !== index + 1) {
				throw new Error(`${where}: sesi ke-${index + 1} bernomor ${session.number}`);
			}
			if (session.puzzles.length === 0) throw new Error(`${where}: sesi ${session.number} kosong`);
			const puzzles = session.puzzles.map(({ id, set }) => {
				const previous = seen.get(id);
				if (previous !== undefined) {
					throw new Error(`${where}: puzzle "${id}" ada di sesi ${previous} dan ${session.number}`);
				}
				seen.set(id, session.number);
				const byId = loaded.sets.get(set);
				if (!byId)
					throw new Error(`${where}: sesi ${session.number} menyebut set "${set}" yang tidak ada`);
				const puzzle = byId.get(id);
				if (!puzzle) throw new Error(`${where}: puzzle "${id}" tidak ada di set "${set}"`);
				return toSessionPuzzle(puzzle, set);
			});
			file.sessions.push(puzzles);
			entry.sessions.push({
				number: session.number,
				count: puzzles.length,
				...ratingRange(puzzles)
			});
			entry.total += puzzles.length;
		});
		if (entry.total !== raw.total) {
			throw new Error(`${where}: total ${raw.total}, sesi berisi ${entry.total} puzzle`);
		}
		built.set(raw.collection, { entry, file });
	}

	const catalog: CatalogFile = {
		version: DATASET_VERSION,
		source: input.source,
		groups: manifest.groups,
		collections: []
	};
	const files: CollectionFile[] = [];
	for (const collection of manifest.collections) {
		const item = built.get(collection.slug);
		if (!item) continue;
		catalog.collections.push(item.entry);
		files.push(item.file);
	}
	return { catalog, collections: files };
}
