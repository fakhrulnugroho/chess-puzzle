// Penyusun akhir data puzzle statis di `static/data/` dari manifest, isi set, dan sesi yang
// dipilih `src/lib/build/`. Dipakai lewat `scripts/build-data.ts`; fungsinya murni agar bisa
// dites. Ia menolak data yang tidak konsisten (jumlah tidak cocok, id ganda, sesi tidak urut),
// jadi kesalahan pemilih puzzle tertangkap sebelum berkas ditulis.

import type { PracticeSessionProvider, PuzzleGroup, SessionPuzzle } from '#lib/api/puzzle.ts';

/** Versi format berkas di `static/data/`; naikkan bila bentuknya berubah. */
export const DATASET_VERSION = 1;

/** Path berkas katalog, relatif terhadap `static/data/`. */
export const CATALOG_PATH = 'catalog.json';

/** Path berkas sesi sebuah koleksi, relatif terhadap `static/data/`. */
export function collectionPath(provider: string, collection: string): string {
	return `sessions/${encodeURIComponent(provider)}/${encodeURIComponent(collection)}.json`;
}

// --- Masukan: manifest, set, dan sesi hasil pemilihan ---

export interface RawSet {
	slug: string;
	name: string;
	mode: string;
	count: number;
	file: string;
}

export interface RawCollection {
	slug: string;
	name: string;
	group: string;
	sets: RawSet[];
}

/** Manifest satu provider: grup katalog, koleksi, dan set tiap koleksi. */
export interface RawManifest {
	provider: string;
	name: string;
	url: string;
	license: string;
	groups: PuzzleGroup[];
	collections: RawCollection[];
}

/** Satu baris JSONL set puzzle. */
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
	provider: string;
	collection: string;
	total: number;
	sessions: { number: number; puzzles: { id: string; set: string }[] }[];
}

export interface DatasetInput {
	manifests: RawManifest[];
	/** Isi set dari `file` di manifest, relatif terhadap folder provider. */
	readSet: (provider: string, file: string) => RawPuzzle[];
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
	provider: string;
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
	/** Hanya provider yang punya sesi, urut seperti katalog api. */
	providers: PracticeSessionProvider[];
	/** Urut seperti katalog puzzle: provider, lalu urutan koleksi di manifest-nya. */
	collections: CatalogCollection[];
}

/** `static/data/sessions/<provider>/<collection>.json`. */
export interface CollectionFile {
	version: number;
	provider: string;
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
const SUPPORTED_MODE = 'solve';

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

/** Salinan puzzle dalam bentuk respons api: field kosong atau nol dibuang. */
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
	provider: string;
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
	// Urut byte seperti `fs.Glob` di api, bukan urutan locale.
	const manifests = [...input.manifests].sort((a, b) =>
		a.provider < b.provider ? -1 : a.provider > b.provider ? 1 : 0
	);
	const collections = new Map<string, LoadedCollection>();
	const key = (provider: string, collection: string) => `${provider}/${collection}`;

	for (const manifest of manifests) {
		const where = `provider ${manifest.provider}`;
		if (manifests.filter((m) => m.provider === manifest.provider).length > 1) {
			throw new Error(`${where}: tercantum dua kali`);
		}
		let groups: Set<string>;
		try {
			groups = groupPaths(manifest.groups ?? []);
		} catch (error) {
			throw new Error(`${where}: ${(error as Error).message}`, { cause: error });
		}
		for (const collection of manifest.collections) {
			if (!groups.has(collection.group)) {
				throw new Error(
					`${where}, koleksi ${collection.slug}: grup "${collection.group}" tidak dikenal`
				);
			}
			const sets = new Map<string, Map<string, RawPuzzle>>();
			for (const set of collection.sets) {
				const at = `${where}, set ${collection.slug}/${set.slug}`;
				if (set.mode !== SUPPORTED_MODE)
					throw new Error(`${at}: mode "${set.mode}" tidak didukung`);
				if (sets.has(set.slug)) throw new Error(`${at}: tercantum dua kali`);
				const puzzles = input.readSet(manifest.provider, set.file);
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
			collections.set(key(manifest.provider, collection.slug), {
				provider: manifest.provider,
				collection,
				sets
			});
		}
	}

	const built = new Map<string, { entry: CatalogCollection; file: CollectionFile }>();
	for (const raw of input.sessions) {
		const where = `sesi ${raw.provider}/${raw.collection}`;
		const loaded = collections.get(key(raw.provider, raw.collection));
		if (!loaded) throw new Error(`${where}: koleksi tidak ada di katalog puzzle`);
		if (built.has(key(raw.provider, raw.collection)))
			throw new Error(`${where}: tercantum dua kali`);
		if (raw.sessions.length === 0) throw new Error(`${where}: tidak ada sesi`);

		const entry: CatalogCollection = {
			provider: raw.provider,
			collection: raw.collection,
			name: loaded.collection.name,
			group: loaded.collection.group,
			total: 0,
			sessions: []
		};
		const file: CollectionFile = {
			version: DATASET_VERSION,
			provider: raw.provider,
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
		built.set(key(raw.provider, raw.collection), { entry, file });
	}

	const catalog: CatalogFile = { version: DATASET_VERSION, providers: [], collections: [] };
	const files: CollectionFile[] = [];
	for (const manifest of manifests) {
		let hasSessions = false;
		for (const collection of manifest.collections) {
			const item = built.get(key(manifest.provider, collection.slug));
			if (!item) continue;
			hasSessions = true;
			catalog.collections.push(item.entry);
			files.push(item.file);
		}
		if (hasSessions) {
			catalog.providers.push({
				slug: manifest.provider,
				name: manifest.name,
				url: manifest.url,
				license: manifest.license,
				groups: manifest.groups
			});
		}
	}
	return { catalog, collections: files };
}
