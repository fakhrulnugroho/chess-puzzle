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

/**
 * Peringkat `from` sampai `to` (1 berarti paling banyak puzzle) mendapat `perColourPerBand` puzzle
 * per warna di setiap band.
 */
export interface TierRule {
	from: number;
	to: number;
	perColourPerBand: number;
}

export interface OpeningGroupRule {
	slug: string;
	name: string;
	/** Tag family Lichess yang digabung ke koleksi ini. */
	families?: string[];
	/** Tag variation Lichess yang digabung ke koleksi ini; menang atas tag family. */
	variations?: string[];
}

/** Satu koleksi middlegame atau endgame, ditentukan oleh theme Lichess. */
export interface ThemedRule {
	slug: string;
	name: string;
	perBand: number;
	/** Theme Lichess yang diklaim koleksi ini, atau `'rest'` untuk sisanya. */
	themes: string[] | 'rest';
	/** Path grup katalog: grup fase atau turunannya. Bawaan: grup fase. */
	group?: string;
}

/**
 * Koleksi satu fase (middlegame atau endgame). Puzzle masuk koleksi pertama di `list` yang
 * mengklaim salah satu theme-nya, selain itu ke koleksi `'rest'` (tepat satu).
 */
export interface ThemedPhaseRules {
	/** Path grup katalog fase. */
	group: string;
	/**
	 * Stok paling sedikit sebuah koleksi theme di satu band. Di bawahnya koleksi itu tidak punya
	 * sesi di band tersebut, dan puzzle-nya masuk koleksi `'rest'`. Bawaan 1: tidak ada yang dipindah.
	 */
	minPerBand?: number;
	list: ThemedRule[];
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
	openings: {
		group: string;
		sets: { white: SetRule; black: SetRule };
		takeTop: number;
		tiers: TierRule[];
		ignore: { generic: string[]; rare: string[] };
		groups: OpeningGroupRule[];
	};
	middlegame: ThemedPhaseRules;
	endgames: ThemedPhaseRules;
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
