// Stok puzzle per koleksi dan band rating, untuk menentukan jatah per band sebelum data dibentuk.
// Pemindai ini hanya menghitung, tidak menyimpan baris, jadi seluruh dump bisa dibaca dengan memori
// kecil. Koleksinya sama dengan build: opening (per warna pemain), middlegame, dan endgame.

import {
	bandOf,
	endgameSlug,
	lookupOpening,
	phaseCollections,
	registerOpening,
	type BandPlan,
	type LichessPlan,
	type OpeningInfo
} from './plan.ts';
import { colourOf, compare, keep, phaseOf, type LichessRow, type Reject } from './row.ts';

/** Berapa opening tepat di bawah `takeTop` yang dicantumkan laporan. */
const BELOW_CUT = 5;

/** Rincian baris dump di satu band. */
export interface BandTally {
	/** Baris dengan rating di band ini, sebelum filter kualitas. */
	rows: number;
	/** Baris yang lolos filter kualitas band. */
	kept: number;
	opening: number;
	middlegame: number;
	endgame: number;
	/** Lolos filter tanpa tema fase. */
	noPhase: number;
	/** Opening yang family-nya diabaikan. */
	ignored: number;
}

const emptyTally = (): BandTally => ({
	rows: 0,
	kept: 0,
	opening: 0,
	middlegame: 0,
	endgame: 0,
	noPhase: 0,
	ignored: 0
});

/** Menghitung baris dump yang lolos filter band-nya, per koleksi dan band. */
export class StockScan {
	/** Baris dengan rating di luar `bands.rating`. */
	outOfRange = 0;
	readonly tallies: BandTally[];
	/** Slug opening → hitungan per band, lalu per warna pemain (`WHITE`, `BLACK`). */
	readonly openingCounts = new Map<string, number[][]>();
	/** Slug koleksi middlegame/endgame → hitungan per band. */
	readonly phaseCounts = new Map<string, number[]>();
	readonly openings = new Map<string, OpeningInfo>();
	readonly malformed: Reject[] = [];
	private readonly lichess: LichessPlan;
	private readonly bands: BandPlan;

	constructor(lichess: LichessPlan, bands: BandPlan) {
		this.lichess = lichess;
		this.bands = bands;
		this.tallies = bands.bands.map(emptyTally);
	}

	add(row: LichessRow) {
		const index = bandOf(this.bands, row.rating);
		if (index === null) {
			this.outOfRange++;
			return;
		}
		const tally = this.tallies[index];
		tally.rows++;
		if (!keep(this.bands.bands[index].filter, row)) return;
		tally.kept++;

		const phase = phaseOf(row.themes);
		if (phase === 'opening') {
			const opening = lookupOpening(this.lichess, row.openingTags);
			if (!opening) {
				tally.ignored++;
				return;
			}
			const colour = colourOf(row.fen);
			if (colour === null) {
				this.malformed.push({ id: row.id, reason: `FEN "${row.fen}" tanpa sisi yang jalan` });
				return;
			}
			registerOpening(this.lichess, this.openings, opening);
			let counts = this.openingCounts.get(opening.slug);
			if (!counts) {
				counts = this.bands.bands.map(() => [0, 0]);
				this.openingCounts.set(opening.slug, counts);
			}
			counts[index][colour]++;
			tally.opening++;
		} else if (phase === 'middlegame' || phase === 'endgame') {
			const slug =
				phase === 'endgame' ? endgameSlug(this.lichess, row.themes) : this.lichess.middlegame.slug;
			let counts = this.phaseCounts.get(slug);
			if (!counts) {
				counts = this.bands.bands.map(() => 0);
				this.phaseCounts.set(slug, counts);
			}
			counts[index]++;
			tally[phase]++;
		} else {
			tally.noPhase++;
		}
	}
}

export interface OpeningStock extends OpeningInfo {
	/** Per band, lalu per warna pemain. */
	counts: number[][];
	total: number;
}

export interface PhaseStock {
	slug: string;
	group: string;
	/** Per band. */
	counts: number[];
	total: number;
}

export interface StockResult {
	/** Kunci band (batas bawah rating), searah dengan semua hitungan per band. */
	bands: number[];
	tallies: BandTally[];
	outOfRange: number;
	/** Opening peringkat 1 sampai `takeTop`, menurut jumlah semua band dan kedua warna. */
	openings: OpeningStock[];
	/** Opening tepat di bawah batas `takeTop`. */
	belowCut: OpeningStock[];
	/** Middlegame lalu endgame, dalam urutan konfigurasi. */
	phases: PhaseStock[];
	rows: number;
	malformed: Reject[];
}

const sum = (list: number[]) => list.reduce((total, n) => total + n, 0);

/**
 * Peringkat opening dihitung dari seluruh band, sama seperti build: terbanyak dulu, lalu menurut
 * slug. Daftar koleksi berlaku untuk semua band; band hanya membedakan isinya.
 */
export function buildStock(
	scan: StockScan,
	lichess: LichessPlan,
	bands: BandPlan,
	rows: number,
	rejected: Reject[]
): StockResult {
	const takeTop = lichess.perColour.length;
	const ranked = [...scan.openings.values()]
		.map((opening): OpeningStock => {
			const counts = scan.openingCounts.get(opening.slug)!;
			return { ...opening, counts, total: sum(counts.map(sum)) };
		})
		.sort((a, b) => b.total - a.total || compare(a.slug, b.slug));
	const phases = phaseCollections(lichess).map(({ slug, group }): PhaseStock => {
		const counts = scan.phaseCounts.get(slug) ?? bands.bands.map(() => 0);
		return { slug, group, counts, total: sum(counts) };
	});
	return {
		bands: bands.bands.map((band) => band.key),
		tallies: scan.tallies,
		outOfRange: scan.outOfRange,
		openings: ranked.slice(0, takeTop),
		belowCut: ranked.slice(takeTop, takeTop + BELOW_CUT),
		phases,
		rows,
		malformed: [...rejected, ...scan.malformed]
	};
}
