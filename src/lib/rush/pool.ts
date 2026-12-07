// Pool Puzzle Rush statis di `static/data/rush.json`, disusun dari manifest dan isi bucket yang
// dipilih `src/lib/build/rush.ts` (dipanggil `scripts/build-data.ts`). Ia menolak pool yang tidak
// konsisten: bucket tidak bersambung, isi tidak sesuai manifest, id ganda, atau tangga tidak sah.

import { RUSH_MODE_IDS, isRushMode, type RushMode, type RushPuzzle } from '#lib/api/puzzle-rush.ts';
import { DATASET_VERSION } from '#lib/puzzle/band-dataset.ts';

/** Path berkas pool, relatif terhadap `static/data/`. */
export const RUSH_POOL_PATH = 'rush.json';

// --- Masukan: manifest dan isi bucket hasil pemilihan ---

export interface RatingRange {
	min: number;
	max: number;
}

/** Manifest pool: bucket rating beserta berkasnya dan langkah tangga tiap mode. */
export interface RawRushManifest {
	source: string;
	name: string;
	url: string;
	license: string;
	upstream_version: string;
	bucket_width: number;
	buckets: { rating: RatingRange; file: string; count: number }[];
	ladders: Record<string, { rating: RatingRange; count: number }[]>;
}

// --- Keluaran: format `static/data/rush.json` ---

export interface RushBucket extends RatingRange {
	/** Urut rating, lalu id. */
	puzzles: RushPuzzle[];
}

/** Satu langkah tangga: ambil `count` puzzle dari `buckets[bucket]`. */
export interface RushLadderStep {
	bucket: number;
	count: number;
}

export interface RushPoolFile {
	version: number;
	source: string;
	name: string;
	url: string;
	license: string;
	upstream_version: string;
	/** Dari rating terendah, bersambung tanpa celah. */
	buckets: RushBucket[];
	/** Langkah tiap mode, dari bucket termudah ke atas. */
	ladders: Record<RushMode, RushLadderStep[]>;
}

const before = (a: RushPuzzle, b: RushPuzzle) =>
	a.rating !== b.rating ? a.rating < b.rating : a.id < b.id;

/**
 * Membentuk pool dari manifest dan isi tiap bucket. Galat bila bucket tidak bersambung atau tidak
 * selebar `bucket_width`, isi bucket tidak sesuai manifest (jumlah, rentang rating, urutan), ada id
 * ganda, atau tangga tiap mode tidak sah.
 */
export function buildRushPool(
	manifest: RawRushManifest,
	readBucket: (file: string) => RushPuzzle[]
): RushPoolFile {
	if (!manifest.source) throw new Error('source tidak ada');
	if (!manifest.upstream_version) throw new Error('upstream_version tidak ada');
	if (!(manifest.bucket_width >= 1)) throw new Error('bucket_width minimal 1');
	if (!manifest.buckets?.length) throw new Error('buckets kosong');

	const seen = new Map<string, string>();
	const files = new Set<string>();
	const buckets = manifest.buckets.map((bucket, index): RushBucket => {
		const at = `buckets[${index}] (${bucket.rating.min}-${bucket.rating.max})`;
		if (bucket.rating.max - bucket.rating.min + 1 !== manifest.bucket_width) {
			throw new Error(`${at}: rentang tidak selebar bucket_width ${manifest.bucket_width}`);
		}
		const previous = manifest.buckets[index - 1];
		if (previous && bucket.rating.min !== previous.rating.max + 1) {
			throw new Error(`${at}: harus mulai tepat sesudah bucket sebelumnya`);
		}
		if (!bucket.file.endsWith('.jsonl') || files.has(bucket.file)) {
			throw new Error(`${at}: berkas "${bucket.file}" bukan .jsonl atau tercantum dua kali`);
		}
		files.add(bucket.file);

		const puzzles = readBucket(bucket.file);
		puzzles.forEach((puzzle, line) => {
			const where = `${bucket.file}:${line + 1}`;
			if (!puzzle.id || !puzzle.fen || !puzzle.moves?.length) {
				throw new Error(`${where}: id, fen, dan moves wajib ada`);
			}
			if (!(puzzle.rating >= bucket.rating.min && puzzle.rating <= bucket.rating.max)) {
				throw new Error(`${where}: rating ${puzzle.rating} di luar bucket`);
			}
			const other = seen.get(puzzle.id);
			if (other) throw new Error(`${where}: puzzle ${puzzle.id} sudah ada di ${other}`);
			seen.set(puzzle.id, bucket.file);
			if (line > 0 && !before(puzzles[line - 1], puzzle)) {
				throw new Error(`${where}: urutan salah; berkas harus urut rating lalu id`);
			}
		});
		if (puzzles.length !== bucket.count) {
			throw new Error(`${at}: berisi ${puzzles.length} puzzle, manifest ${bucket.count}`);
		}
		return {
			min: bucket.rating.min,
			max: bucket.rating.max,
			puzzles: puzzles.map(({ id, fen, moves, rating }) => ({ id, fen, moves, rating }))
		};
	});

	const ladders = {} as Record<RushMode, RushLadderStep[]>;
	for (const [mode, steps] of Object.entries(manifest.ladders ?? {})) {
		if (!isRushMode(mode)) throw new Error(`ladders.${mode}: mode tidak dikenal`);
		if (steps.length === 0) throw new Error(`ladders.${mode} kosong`);
		let previous = -1;
		ladders[mode] = steps.map((step, index) => {
			const at = `ladders.${mode}[${index}]`;
			const bucket = buckets.findIndex(
				(item) => item.min === step.rating.min && item.max === step.rating.max
			);
			if (bucket < 0) throw new Error(`${at}: rentang rating bukan bucket pool`);
			if (bucket <= previous) throw new Error(`${at}: bucket harus sesudah langkah sebelumnya`);
			if (!(step.count >= 1 && step.count <= buckets[bucket].puzzles.length)) {
				throw new Error(`${at}: count harus 1 sampai ${buckets[bucket].puzzles.length}`);
			}
			previous = bucket;
			return { bucket, count: step.count };
		});
	}
	for (const mode of RUSH_MODE_IDS) {
		if (!ladders[mode]) throw new Error(`ladders.${mode} tidak ada`);
	}

	return {
		version: DATASET_VERSION,
		source: manifest.source,
		name: manifest.name,
		url: manifest.url,
		license: manifest.license,
		upstream_version: manifest.upstream_version,
		buckets,
		ladders
	};
}
