// Format data puzzle per band rating di `static/data/` (versi 3): katalog yang di-precache dan satu
// berkas per band yang diunduh saat dibutuhkan. Penyusunnya, `buildBandDataset`, dipanggil skrip
// build lewat `src/lib/build/pipeline.ts`; fungsinya murni dan menolak data yang tidak konsisten,
// jadi kesalahan pemilih puzzle tertangkap sebelum berkas ditulis.
//
// Aplikasi masih membaca format versi 2 (`dataset.ts`) sampai pemuatnya diganti; selama itu
// katalog versi ini ditolak pemuat dengan galat versi, sedangkan pool Puzzle Rush tetap versi 2.

import type { DataSource, PuzzleGroup, SessionPuzzle } from '#lib/api/puzzle.ts';
import type { RatingRange } from '#lib/rush/pool.ts';

/** Versi format katalog dan berkas band; naikkan bila bentuknya berubah. */
export const BAND_DATASET_VERSION = 3;

/** Path berkas katalog, relatif terhadap `static/data/`. */
export const BAND_CATALOG_PATH = 'catalog.json';

/**
 * Path berkas sebuah band. `hash` diambil dari isi berkas, jadi berkas dengan isi lain selalu
 * bernama lain dan salinan lama di cache perangkat tidak pernah terbaca sebagai data baru.
 */
export function bandFilePath(band: number, hash: string): string {
	return `bands/${band}.${hash}.json`;
}

// --- Keluaran: format `static/data/` ---

export interface CatalogBand {
	/** Batas bawah rating band, juga kuncinya. */
	band: number;
	rating_min: number;
	rating_max: number;
	/** Path berkas band, relatif terhadap `static/data/`. */
	file: string;
	/** Ukuran berkas band dalam byte, untuk ditampilkan sebelum diunduh. */
	bytes: number;
	/** Jumlah puzzle di band ini, semua koleksi. */
	total: number;
}

export interface CatalogCollectionBand {
	band: number;
	sessions: number;
	total: number;
}

export interface BandCatalogCollection {
	collection: string;
	name: string;
	/** Path slug grup, dipisah `.`. */
	group: string;
	/** Hanya band yang punya puzzle koleksi ini, urut naik. */
	bands: CatalogCollectionBand[];
}

/** `static/data/catalog.json` versi 3. */
export interface BandCatalogFile {
	version: number;
	source: DataSource;
	/** Pohon grup dalam urutan tampil. */
	groups: PuzzleGroup[];
	/** Hanya band yang punya puzzle, urut naik. */
	bands: CatalogBand[];
	/** Koleksi dalam urutan tampil. */
	collections: BandCatalogCollection[];
}

export interface BandFileCollection {
	collection: string;
	/** Indeks ke-i adalah sesi nomor i + 1, puzzle dalam urutan main. */
	sessions: SessionPuzzle[][];
}

/** `static/data/bands/<band>.<hash>.json`. */
export interface BandFile {
	version: number;
	band: number;
	/** Hanya koleksi yang punya puzzle di band ini, dalam urutan katalog. */
	collections: BandFileCollection[];
}

/** Berkas band yang siap ditulis: `text` persis isi berkas, sumber `bytes` dan hash di katalog. */
export interface BandDatasetFile {
	path: string;
	text: string;
}

export interface BandDataset {
	catalog: BandCatalogFile;
	files: BandDatasetFile[];
}

// --- Masukan ---

export interface BandDatasetInput {
	source: DataSource;
	groups: PuzzleGroup[];
	/** Semua band dalam urutan naik, termasuk yang mungkin kosong. */
	bands: { band: number; rating: RatingRange }[];
	/** Koleksi dalam urutan tampil, dengan sesi per band. */
	collections: {
		slug: string;
		name: string;
		group: string;
		bands: { band: number; sessions: SessionPuzzle[][] }[];
	}[];
	/** Sidik jari pendek dari isi berkas, untuk nama berkas band. */
	hash: (text: string) => string;
}

const GROUP_SEP = '.';
const MAX_GROUP_DEPTH = 2;

/** Isi berkas JSON seperti yang ditulis skrip build. */
export function serialize(value: unknown): string {
	return `${JSON.stringify(value)}\n`;
}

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

/** Salinan puzzle untuk berkas band: field kosong dibuang. */
function toSessionPuzzle(puzzle: SessionPuzzle): SessionPuzzle {
	const out: SessionPuzzle = {
		id: puzzle.id,
		fen: puzzle.fen,
		moves: puzzle.moves,
		set: puzzle.set
	};
	if (puzzle.alternatives?.length) out.alternatives = puzzle.alternatives;
	if (puzzle.rating) out.rating = puzzle.rating;
	return out;
}

/**
 * Membentuk katalog dan berkas tiap band. Galat bila data tidak konsisten: grup atau band tidak
 * dikenal, koleksi atau band tercantum dua kali, koleksi tanpa puzzle, sesi kosong, puzzle tanpa
 * isi atau set, rating puzzle di luar band-nya, atau id puzzle ganda di seluruh dataset.
 */
export function buildBandDataset(input: BandDatasetInput): BandDataset {
	const groups = groupPaths(input.groups ?? []);
	const ranges = new Map<number, RatingRange>();
	for (const { band, rating } of input.bands) {
		if (ranges.has(band)) throw new Error(`band ${band} tercantum dua kali`);
		if (rating.min !== band || rating.max < rating.min) {
			throw new Error(`band ${band}: rentang ${rating.min}-${rating.max} tidak sah`);
		}
		ranges.set(band, rating);
	}

	const slugs = new Set<string>();
	/** Id puzzle → letaknya, untuk pesan id ganda. */
	const seen = new Map<string, string>();
	/** Band → koleksi berisi sesi, dalam urutan katalog. */
	const byBand = new Map<number, BandFileCollection[]>();
	const collections: BandCatalogCollection[] = [];

	for (const collection of input.collections) {
		const where = `koleksi ${collection.slug}`;
		if (!collection.slug) throw new Error('koleksi tanpa slug');
		if (slugs.has(collection.slug)) throw new Error(`${where}: tercantum dua kali`);
		slugs.add(collection.slug);
		if (!collection.name) throw new Error(`${where}: tanpa nama`);
		if (!groups.has(collection.group)) {
			throw new Error(`${where}: grup "${collection.group}" tidak dikenal`);
		}

		const entry: BandCatalogCollection = {
			collection: collection.slug,
			name: collection.name,
			group: collection.group,
			bands: []
		};
		const bandsSeen = new Set<number>();
		for (const { band, sessions } of collection.bands) {
			const at = `${where} band ${band}`;
			const range = ranges.get(band);
			if (!range) throw new Error(`${at}: band tidak dikenal`);
			if (bandsSeen.has(band)) throw new Error(`${at}: tercantum dua kali`);
			bandsSeen.add(band);
			if (sessions.length === 0) throw new Error(`${at}: tidak ada sesi`);

			let total = 0;
			const out = sessions.map((session, index) => {
				const number = index + 1;
				if (session.length === 0) throw new Error(`${at}: sesi ${number} kosong`);
				return session.map((puzzle) => {
					if (!puzzle.id || !puzzle.fen || !puzzle.moves?.length || !puzzle.set) {
						throw new Error(`${at}: sesi ${number} punya puzzle tanpa id, fen, moves, atau set`);
					}
					const rating = puzzle.rating;
					if (rating === undefined || rating < range.min || rating > range.max) {
						throw new Error(`${at}: puzzle "${puzzle.id}" berating ${rating} di luar band`);
					}
					const previous = seen.get(puzzle.id);
					if (previous) {
						throw new Error(`${at}: puzzle "${puzzle.id}" sudah ada di ${previous}`);
					}
					seen.set(puzzle.id, `${collection.slug} band ${band} sesi ${number}`);
					total++;
					return toSessionPuzzle(puzzle);
				});
			});
			entry.bands.push({ band, sessions: out.length, total });
			let list = byBand.get(band);
			if (!list) {
				list = [];
				byBand.set(band, list);
			}
			list.push({ collection: collection.slug, sessions: out });
		}
		if (entry.bands.length === 0) throw new Error(`${where}: tanpa puzzle`);
		entry.bands.sort((a, b) => a.band - b.band);
		collections.push(entry);
	}

	const catalog: BandCatalogFile = {
		version: BAND_DATASET_VERSION,
		source: input.source,
		groups: input.groups,
		bands: [],
		collections
	};
	const files: BandDatasetFile[] = [];
	for (const [band, rating] of [...ranges].sort(([a], [b]) => a - b)) {
		const list = byBand.get(band);
		if (!list) continue;
		const file: BandFile = { version: BAND_DATASET_VERSION, band, collections: list };
		const text = serialize(file);
		const path = bandFilePath(band, input.hash(text));
		files.push({ path, text });
		catalog.bands.push({
			band,
			rating_min: rating.min,
			rating_max: rating.max,
			file: path,
			bytes: new TextEncoder().encode(text).length,
			total: list.reduce(
				(sum, { sessions }) => sum + sessions.reduce((n, session) => n + session.length, 0),
				0
			)
		});
	}
	return { catalog, files };
}
