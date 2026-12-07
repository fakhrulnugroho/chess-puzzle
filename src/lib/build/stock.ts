// Stok puzzle per koleksi dan band rating dari hasil pindai `LichessScan`, untuk menentukan jatah
// per band (`build-data --report-only`). Koleksinya sama dengan build: opening (per warna pemain),
// middlegame, dan endgame.

import { rankOpenings, type BandTally, type LichessScan, type RankedOpening } from './lichess.ts';
import { phaseCollections, type LichessPlan } from './plan.ts';
import type { Reject } from './row.ts';

/** Berapa opening tepat di bawah `takeTop` yang dicantumkan laporan. */
const BELOW_CUT = 5;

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
	openings: RankedOpening[];
	/** Opening tepat di bawah batas `takeTop`. */
	belowCut: RankedOpening[];
	/** Middlegame lalu endgame, dalam urutan konfigurasi. */
	phases: PhaseStock[];
	rows: number;
	malformed: Reject[];
}

export function buildStock(
	scan: LichessScan,
	plan: LichessPlan,
	rows: number,
	rejected: Reject[]
): StockResult {
	const takeTop = plan.perColour.length;
	const ranked = rankOpenings(scan);
	const phases = phaseCollections(plan).map(({ slug, group }): PhaseStock => {
		const counts = scan.phaseCounts.get(slug) ?? plan.bands.bands.map(() => 0);
		return { slug, group, counts, total: counts.reduce((total, n) => total + n, 0) };
	});
	return {
		bands: plan.bands.bands.map((band) => band.key),
		tallies: scan.tallies,
		outOfRange: scan.outOfRange,
		openings: ranked.slice(0, takeTop),
		belowCut: ranked.slice(takeTop, takeTop + BELOW_CUT),
		phases,
		rows,
		malformed: [...rejected, ...scan.malformed]
	};
}
