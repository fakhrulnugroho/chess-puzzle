// Seleksi puzzle Lichess per band rating ke koleksi katalog: opening (satu koleksi per opening, satu
// set per warna pemain), lalu middlegame dan endgame (satu koleksi per theme, satu set `all`).
// Pemindainya juga mencatat stok per band, yang dicetak `build-data --report-only` untuk menentukan
// jatah.

import type { SessionPuzzle } from '#lib/api/puzzle.ts';
import type { SetRule } from './config.ts';
import { ConvertError, convertLichessPuzzle } from './convert.ts';
import {
	bandOf,
	lookupOpening,
	phaseCollections,
	registerOpening,
	themedSlug,
	type LichessPlan,
	type OpeningInfo,
	type PhasePlan
} from './plan.ts';
import {
	better,
	colourOf,
	compare,
	fields,
	keep,
	phaseOf,
	type LichessRow,
	type Reject
} from './row.ts';

/** Satu-satunya set koleksi middlegame dan endgame. */
export const PHASE_SET: SetRule = { set: 'all', name: 'Semua' };

/** Berapa opening tepat di bawah `takeTop` yang dicantumkan laporan, untuk ditinjau saat dump baru. */
const BELOW_CUT = 5;

/**
 * Kandidat terbaik menurut `better`, paling banyak `limit`. Baris ditampung lalu diurut dan dipotong
 * tiap kali jumlahnya mencapai dua kali `limit`, jadi memorinya terbatas walau dump-nya besar, dan
 * hasilnya sama dengan mengurut semua baris lalu mengambil `limit` teratas.
 */
export class TopRows {
	readonly limit: number;
	private rows: LichessRow[] = [];

	constructor(limit: number) {
		if (!Number.isInteger(limit) || limit < 1) throw new Error(`limit minimal 1, dapat ${limit}`);
		this.limit = limit;
	}

	push(row: LichessRow) {
		this.rows.push(row);
		if (this.rows.length >= 2 * this.limit) this.trim();
	}

	/** Paling banyak `limit` kandidat, terbaik dulu. */
	sorted(): readonly LichessRow[] {
		this.trim();
		return this.rows;
	}

	private trim() {
		this.rows.sort(better);
		if (this.rows.length > this.limit) this.rows.length = this.limit;
	}
}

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

/**
 * Membaca baris dump satu per satu. Baris yang lolos filter kualitas band-nya dihitung per koleksi,
 * band, dan set (warna pemain untuk opening), dan kandidat terbaiknya disimpan. Peringkat opening
 * baru diketahui sesudah seluruh dump dibaca, jadi setiap opening menyimpan kandidat untuk jatah
 * tier tertinggi. Kandidat yang disimpan dua kali jatahnya, sebagai cadangan bila ada yang gagal
 * dikonversi.
 */
export class LichessScan {
	/** Baris dengan rating di luar semua band. */
	outOfRange = 0;
	readonly tallies: BandTally[];
	/** Slug opening → hitungan per band, lalu per warna pemain (`WHITE`, `BLACK`). */
	readonly openingCounts = new Map<string, number[][]>();
	/** Slug koleksi middlegame/endgame → hitungan per band. */
	readonly phaseCounts = new Map<string, number[]>();
	/** Slug → kandidat per band, lalu per set. */
	readonly candidates = new Map<string, TopRows[][]>();
	readonly openings = new Map<string, OpeningInfo>();
	readonly malformed: Reject[] = [];
	private readonly plan: LichessPlan;
	private readonly openingLimit: number;
	private readonly phaseLimits: Map<string, number>;

	constructor(plan: LichessPlan) {
		this.plan = plan;
		this.tallies = plan.bands.bands.map(emptyTally);
		this.openingLimit = 2 * Math.max(...plan.perColour);
		this.phaseLimits = new Map(
			phaseCollections(plan).map((phase) => [phase.slug, 2 * phase.perBand])
		);
	}

	add(row: LichessRow) {
		const { plan } = this;
		const index = bandOf(plan.bands, row.rating);
		if (index === null) {
			this.outOfRange++;
			return;
		}
		const tally = this.tallies[index];
		tally.rows++;
		if (!keep(plan.bands.bands[index].filter, row)) return;
		tally.kept++;

		const phase = phaseOf(row.themes);
		if (phase === 'opening') {
			const opening = lookupOpening(plan, row.openingTags);
			if (!opening) {
				tally.ignored++;
				return;
			}
			const colour = colourOf(row.fen);
			if (colour === null) {
				this.malformed.push({ id: row.id, reason: `FEN "${row.fen}" tanpa sisi yang jalan` });
				return;
			}
			registerOpening(plan, this.openings, opening);
			let counts = this.openingCounts.get(opening.slug);
			if (!counts) {
				counts = plan.bands.bands.map(() => [0, 0]);
				this.openingCounts.set(opening.slug, counts);
			}
			counts[index][colour]++;
			tally.opening++;
			this.file(opening.slug, plan.colours.length, this.openingLimit, index, colour, row);
		} else if (phase === 'middlegame' || phase === 'endgame') {
			const slug = themedSlug(phase === 'endgame' ? plan.endgame : plan.middlegame, row.themes);
			let counts = this.phaseCounts.get(slug);
			if (!counts) {
				counts = plan.bands.bands.map(() => 0);
				this.phaseCounts.set(slug, counts);
			}
			counts[index]++;
			tally[phase]++;
			this.file(slug, 1, this.phaseLimits.get(slug)!, index, 0, row);
		} else {
			tally.noPhase++;
		}
	}

	private file(
		slug: string,
		sets: number,
		limit: number,
		band: number,
		set: number,
		row: LichessRow
	) {
		let buckets = this.candidates.get(slug);
		if (!buckets) {
			buckets = this.plan.bands.bands.map(() =>
				Array.from({ length: sets }, () => new TopRows(limit))
			);
			this.candidates.set(slug, buckets);
		}
		buckets[band][set].push(row);
	}
}

export interface RankedOpening extends OpeningInfo {
	/** Per band, lalu per warna pemain. */
	counts: number[][];
	total: number;
}

const sum = (list: number[]) => list.reduce((total, n) => total + n, 0);

/**
 * Opening menurut jumlah kandidat di semua band dan kedua warna, terbanyak dulu, lalu menurut slug.
 * Daftar koleksi berlaku untuk semua band; band hanya membedakan isinya.
 */
export function rankOpenings(scan: LichessScan): RankedOpening[] {
	return [...scan.openings.values()]
		.map((opening) => {
			const counts = scan.openingCounts.get(opening.slug)!;
			return { ...opening, counts, total: sum(counts.map(sum)) };
		})
		.sort((a, b) => b.total - a.total || compare(a.slug, b.slug));
}

/** Puzzle sebuah koleksi di satu band, dengan set asal masing-masing. */
export interface BandSelection {
	band: number;
	puzzles: SessionPuzzle[];
}

export interface SelectedCollection {
	slug: string;
	name: string;
	group: string;
	/** Hanya band yang punya puzzle, urut naik. */
	bands: BandSelection[];
}

export interface CollectionReport {
	slug: string;
	/** Jatah per band, semua set. */
	quota: number;
	/** Puzzle yang diambil per band, searah dengan band rencana. */
	kept: number[];
	rejects: Reject[];
	/** Kandidat yang dipindah ke koleksi sisa fasenya karena stok band-nya di bawah `minPerBand`. */
	merged: number;
}

export interface LichessBuild {
	/** Dalam urutan tampil. */
	collections: SelectedCollection[];
	reports: CollectionReport[];
	/** Opening tepat di bawah batas `takeTop`. */
	belowCut: RankedOpening[];
}

/** Ambil sampai `quota` puzzle dari kandidat terurut; yang gagal konversi diganti berikutnya. */
function selectPuzzles(
	candidates: TopRows | undefined,
	quota: number,
	set: string
): { kept: SessionPuzzle[]; rejects: Reject[] } {
	const kept: SessionPuzzle[] = [];
	const rejects: Reject[] = [];
	for (const row of candidates?.sorted() ?? []) {
		if (kept.length === quota) break;
		try {
			kept.push({ ...convertLichessPuzzle(row.id, row.fen, fields(row.moves), row.rating), set });
		} catch (error) {
			if (!(error instanceof ConvertError)) throw error;
			rejects.push({ id: row.id, reason: error.message });
		}
	}
	return { kept, rejects };
}

/** Satu koleksi dari kandidat per band dan set; band tanpa puzzle dilewati. */
function buildCollection(
	plan: LichessPlan,
	meta: { slug: string; name: string; group: string },
	quota: number,
	sets: SetRule[],
	buckets: TopRows[][] | undefined
): { collection: SelectedCollection; report: CollectionReport } {
	const collection: SelectedCollection = { ...meta, bands: [] };
	const report: CollectionReport = {
		slug: meta.slug,
		quota: quota * sets.length,
		kept: [],
		rejects: [],
		merged: 0
	};
	plan.bands.bands.forEach((band, index) => {
		const puzzles: SessionPuzzle[] = [];
		sets.forEach((set, i) => {
			const { kept, rejects } = selectPuzzles(buckets?.[index][i], quota, set.set);
			puzzles.push(...kept);
			report.rejects.push(...rejects);
		});
		report.kept.push(puzzles.length);
		if (puzzles.length > 0) collection.bands.push({ band: band.key, puzzles });
	});
	return { collection, report };
}

/**
 * Koleksi dalam urutan tampil: menurut posisi grupnya di pohon, lalu urutan pembuatannya. Galat bila
 * koleksi menyebut grup yang tidak ada atau sebuah grup tidak berisi koleksi (judul kosong).
 */
function orderCollections<T extends { slug: string; group: string }>(
	plan: LichessPlan,
	collections: T[]
): T[] {
	const used = new Set<string>();
	for (const { slug, group } of collections) {
		if (!plan.groupPositions.has(group))
			throw new Error(`koleksi "${slug}": grup "${group}" tidak ada`);
		const parts = group.split('.');
		for (let i = 1; i <= parts.length; i++) used.add(parts.slice(0, i).join('.'));
	}
	for (const path of plan.groupPositions.keys()) {
		if (!used.has(path)) throw new Error(`grup "${path}" tidak punya koleksi`);
	}
	const position = (c: T) => plan.groupPositions.get(c.group)!;
	return collections
		.map((collection, order) => ({ collection, order }))
		.sort((a, b) => position(a.collection) - position(b.collection) || a.order - b.order)
		.map(({ collection }) => collection);
}

/**
 * Koleksi satu fase dalam urutan konfigurasi. Koleksi theme yang stoknya di sebuah band di bawah
 * `minPerBand` tidak punya sesi di band itu; kandidatnya ditambahkan ke kandidat koleksi sisa di band
 * yang sama. Stok sekecil itu tersimpan utuh di kandidat (`planPhase` menjaga `minPerBand` paling
 * besar `perBand`), jadi hasilnya sama dengan bila puzzle itu sejak awal masuk koleksi sisa. Hasil
 * pindai tidak diubah.
 */
function buildPhase(
	scan: LichessScan,
	plan: LichessPlan,
	phase: PhasePlan
): { collection: SelectedCollection; report: CollectionReport }[] {
	const rest = phase.collections[phase.rest];
	const restCandidates = plan.bands.bands.map((_, band) => {
		const rows = new TopRows(2 * rest.perBand);
		for (const row of scan.candidates.get(rest.slug)?.[band][0].sorted() ?? []) rows.push(row);
		return rows;
	});
	const meta = (c: PhasePlan['collections'][number]) => ({
		slug: c.slug,
		name: c.name,
		group: c.group
	});

	const built = phase.collections.map((item) => {
		if (item.rest) return null;
		const counts = scan.phaseCounts.get(item.slug);
		let merged = 0;
		const buckets = scan.candidates.get(item.slug)?.map((sets, band) => {
			if ((counts?.[band] ?? 0) >= phase.minPerBand) return sets;
			for (const row of sets[0].sorted()) {
				restCandidates[band].push(row);
				merged++;
			}
			return [];
		});
		const result = buildCollection(plan, meta(item), item.perBand, [PHASE_SET], buckets);
		result.report.merged = merged;
		return result;
	});
	built[phase.rest] = buildCollection(
		plan,
		meta(rest),
		rest.perBand,
		[PHASE_SET],
		restCandidates.map((rows) => [rows])
	);
	return built as { collection: SelectedCollection; report: CollectionReport }[];
}

/** Memilih puzzle semua koleksi di setiap band dari hasil pindai dump. */
export function buildLichess(scan: LichessScan, plan: LichessPlan): LichessBuild {
	const takeTop = plan.perColour.length;
	const ranked = rankOpenings(scan);
	if (ranked.length < takeTop) {
		throw new Error(
			`openings.takeTop ${takeTop}, tetapi hanya ${ranked.length} opening yang punya puzzle`
		);
	}
	const collections: SelectedCollection[] = [];
	const reports: CollectionReport[] = [];

	ranked.slice(0, takeTop).forEach((opening, rank) => {
		const { collection, report } = buildCollection(
			plan,
			{ slug: opening.slug, name: opening.name, group: plan.openingGroup },
			plan.perColour[rank],
			plan.colours,
			scan.candidates.get(opening.slug)
		);
		reports.push(report);
		if (collection.bands.length === 0) {
			throw new Error(`opening "${opening.slug}": tidak ada kandidatnya yang bisa dikonversi`);
		}
		collections.push(collection);
	});

	for (const phase of [plan.middlegame, plan.endgame]) {
		for (const { collection, report } of buildPhase(scan, plan, phase)) {
			reports.push(report);
			if (collection.bands.length === 0) {
				throw new Error(`koleksi "${collection.slug}": tanpa puzzle; periksa tema-temanya`);
			}
			collections.push(collection);
		}
	}

	return {
		collections: orderCollections(plan, collections),
		reports,
		belowCut: ranked.slice(takeTop, takeTop + BELOW_CUT)
	};
}
