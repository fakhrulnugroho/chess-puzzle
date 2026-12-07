// Tipe konfigurasi pembentuk data puzzle (`scripts/dataset.config.ts`). Pipeline ini membaca dump
// Lichess dan menghasilkan `static/data/`; aturannya ditulis di berkas konfigurasi, bukan di kode.

import type { DataSource, PuzzleGroup } from '#lib/api/puzzle.ts';
import type { RushMode } from '#lib/api/puzzle-rush.ts';
import type { RatingRange } from '#lib/rush/pool.ts';

/** Filter kualitas: puzzle harus di rentang rating dan sudah mapan. */
export interface KeepFilter {
	rating: RatingRange;
	/** Paling tinggi; deviasi besar berarti rating puzzle belum stabil. */
	maxRatingDeviation: number;
	minPopularity: number;
	minPlays: number;
}

export interface SetRule {
	/** Slug set di koleksinya. */
	set: string;
	name: string;
}

export interface LevelRule extends SetRule {
	rating: RatingRange;
}

/** Peringkat `from` sampai `to` (1 berarti paling banyak puzzle) mendapat `perColour` puzzle per warna. */
export interface TierRule {
	from: number;
	to: number;
	perColour: number;
}

export interface OpeningGroupRule {
	slug: string;
	name: string;
	/** Tag family Lichess yang digabung ke koleksi ini. */
	families?: string[];
	/** Tag variation Lichess yang digabung ke koleksi ini; menang atas tag family. */
	variations?: string[];
}

export interface PhaseRule {
	/** Path grup katalog. */
	group: string;
	slug: string;
	name: string;
	perLevel: number;
}

export interface EndgameRule {
	slug: string;
	name: string;
	perLevel: number;
	/** Theme endgame Lichess yang diklaim koleksi ini, atau `'rest'` untuk sisanya. */
	themes: string[] | 'rest';
}

/**
 * Band rating latihan: `rating` dipotong jadi band selebar `width`, dikenali dari batas bawahnya.
 * Band ikut mengidentifikasi sesi, jadi batasnya tidak ikut aturan seleksi.
 */
export interface BandRules {
	rating: RatingRange;
	width: number;
}

export interface LichessRules {
	/** Tanggal unduh dump; ikut tercatat sebagai `upstream_version`. */
	version: string;
	/** Sidik jari berkas dump. */
	sha256: string;
	catalogGroups: PuzzleGroup[];
	/**
	 * Filter kualitas per rentang rating; rentangnya bersambung, batasnya di tepi band, dan menutup
	 * `bands.rating` persis.
	 */
	quality: KeepFilter[];
	/** Diganti `quality` dan band di tahap 1b. */
	keepOnly: KeepFilter;
	/** Diganti band di tahap 1b. */
	levels: LevelRule[];
	openings: {
		group: string;
		sets: { white: SetRule; black: SetRule };
		takeTop: number;
		tiers: TierRule[];
		ignore: { generic: string[]; rare: string[] };
		groups: OpeningGroupRule[];
	};
	middlegame: PhaseRule;
	endgames: { group: string; list: EndgameRule[] };
}

export interface SessionRules {
	/** Jumlah puzzle per sesi. */
	size: number;
	/** Sisa yang kurang dari ini digabung ke sesi sebelumnya; 0 berarti tidak pernah digabung. */
	minLast: number;
}

/** Aturan satu rentang bucket pool rush; filternya berlaku untuk tiap bucket di dalamnya. */
export interface RushRangeRule {
	rating: RatingRange;
	perBucket: number;
	maxRatingDeviation: number;
	minPopularity: number;
	minPlays: number;
	/** Tag panjang solusi Lichess yang diterima. */
	lengths: string[];
}

export interface RushLadderRule {
	rating: RatingRange;
	perBucket: number;
}

export interface RushRules {
	rating: RatingRange;
	bucketWidth: number;
	ranges: RushRangeRule[];
	themeCap: {
		/** Persen dari `perBucket`. */
		maxShare: number;
		/** Tema yang tidak dihitung. */
		ignore: string[];
	};
	ladders: Record<RushMode, RushLadderRule[]>;
}

export interface DatasetConfig {
	bands: BandRules;
	lichess: LichessRules;
	sessions: SessionRules;
	rush: RushRules;
}

/** Satu-satunya sumber data: dump puzzle Lichess. Ditampilkan sebagai kredit di aplikasi. */
export const SOURCE: DataSource = {
	name: 'Lichess',
	url: 'https://database.lichess.org/#puzzles',
	license: 'CC0-1.0'
};

/**
 * Prefiks id puzzle, mis. `lichess:00sHx`. Riwayat latihan dan Puzzle Rush merujuk puzzle lewat id
 * ini, jadi jangan diubah.
 */
export const PUZZLE_ID_PREFIX = 'lichess:';
