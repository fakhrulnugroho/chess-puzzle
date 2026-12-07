// Seleksi puzzle Lichess ke koleksi katalog: opening (satu koleksi per opening, dua set per warna),
// middlegame, dan endgame (satu set per level). Hasilnya manifest dan isi set dalam bentuk yang
// dibaca `buildDataset`.

import type { RawCollection, RawManifest, RawPuzzle } from '#lib/puzzle/dataset.ts';
import { PROVIDER, PROVIDER_LICENSE, PROVIDER_NAME, PROVIDER_URL } from './config.ts';
import { ConvertError, convertLichessPuzzle } from './convert.ts';
import {
	endgameSlug,
	levelOf,
	lookupOpening,
	passes,
	phaseCollections,
	type LichessPlan,
	type OpeningInfo
} from './plan.ts';
import { better, colourOf, compare, fields, phaseOf, type LichessRow, type Reject } from './row.ts';
import type { SetRule } from './config.ts';

/** Berapa opening tepat di bawah `takeTop` yang dicantumkan laporan, untuk ditinjau saat dump baru. */
const BELOW_CUT = 5;

/**
 * Membaca baris dump satu per satu dan menyimpan kandidat yang lolos `keepOnly` per koleksi dan
 * set: warna pemain untuk opening, level untuk yang lain.
 */
export class LichessScan {
	kept = 0;
	/** Baris lolos filter yang family-nya diabaikan. */
	ignored = 0;
	/** Baris lolos filter tanpa tema fase. */
	noPhase = 0;
	readonly malformed: Reject[] = [];
	readonly candidates = new Map<string, LichessRow[][]>();
	readonly openings = new Map<string, OpeningInfo>();
	private readonly plan: LichessPlan;

	constructor(plan: LichessPlan) {
		this.plan = plan;
	}

	add(row: LichessRow) {
		const { plan } = this;
		if (!passes(plan, row)) return;
		this.kept++;
		const phase = phaseOf(row.themes);
		if (phase === 'opening') {
			const opening = lookupOpening(plan, row.openingTags);
			if (!opening) {
				this.ignored++;
				return;
			}
			const colour = colourOf(row.fen);
			if (colour === null) {
				this.malformed.push({ id: row.id, reason: `FEN "${row.fen}" tanpa sisi yang jalan` });
				return;
			}
			this.addOpening(opening);
			this.file(opening.slug, plan.colours.length, colour, row);
		} else if (phase === 'middlegame' || phase === 'endgame') {
			const level = levelOf(plan, row.rating);
			// Level menutup keepOnly.rating; `planLichess` memeriksanya.
			if (level === null)
				throw new Error(`puzzle ${row.id}: rating ${row.rating} tidak ada di level mana pun`);
			const slug = phase === 'endgame' ? endgameSlug(plan, row.themes) : plan.middlegame.slug;
			this.file(slug, plan.levels.length, level, row);
		} else {
			this.noPhase++;
		}
	}

	/** Opening dari tag family tidak boleh memakai slug aturan atau family lain. */
	private addOpening(opening: OpeningInfo) {
		const previous = this.openings.get(opening.slug);
		if (previous) {
			if (previous.tag !== opening.tag) {
				throw new Error(
					`family "${previous.tag}" dan "${opening.tag}" sama-sama berslug "${opening.slug}"; letakkan di openings.groups`
				);
			}
			return;
		}
		const owner = this.plan.reserved.get(opening.slug);
		if (opening.tag !== '' && owner) {
			throw new Error(
				`family "${opening.tag}" berslug "${opening.slug}", slug milik ${owner}; klaim di sebuah grup atau abaikan`
			);
		}
		this.openings.set(opening.slug, opening);
	}

	private file(slug: string, buckets: number, bucket: number, row: LichessRow) {
		let groups = this.candidates.get(slug);
		if (!groups) {
			groups = Array.from({ length: buckets }, () => []);
			this.candidates.set(slug, groups);
		}
		groups[bucket].push(row);
	}
}

export interface RankedOpening extends OpeningInfo {
	perColour: number[];
	total: number;
}

/** Opening menurut jumlah kandidat (dua warna digabung), terbanyak dulu, lalu menurut slug. */
export function rankOpenings(scan: LichessScan): RankedOpening[] {
	return [...scan.openings.values()]
		.map((opening) => {
			const perColour = (scan.candidates.get(opening.slug) ?? []).map((bucket) => bucket.length);
			return { ...opening, perColour, total: perColour.reduce((sum, n) => sum + n, 0) };
		})
		.sort((a, b) => b.total - a.total || compare(a.slug, b.slug));
}

export interface CollectionReport {
	slug: string;
	limit: number;
	/** Kandidat per set. */
	candidates: number[];
	/** Puzzle yang diambil per set. */
	kept: number[];
	rejects: Reject[];
}

export interface LichessBuild {
	manifest: RawManifest;
	/** Isi tiap set, menurut `file` di manifest. */
	files: Map<string, RawPuzzle[]>;
	reports: CollectionReport[];
	/** Opening tepat di bawah batas `takeTop`. */
	belowCut: RankedOpening[];
}

/** Ambil sampai `limit` puzzle dari kandidat menurut urutan seleksi; yang gagal konversi diganti. */
function selectPuzzles(
	plan: LichessPlan,
	candidates: LichessRow[],
	limit: number
): { kept: RawPuzzle[]; rejects: Reject[] } {
	const kept: RawPuzzle[] = [];
	const rejects: Reject[] = [];
	for (const row of [...candidates].sort(better)) {
		if (kept.length === limit) break;
		const difficulty = (levelOf(plan, row.rating) ?? 0) + 1;
		try {
			kept.push(convertLichessPuzzle(row.id, row.fen, fields(row.moves), difficulty, row.rating));
		} catch (error) {
			if (!(error instanceof ConvertError)) throw error;
			rejects.push({ id: row.id, reason: error.message });
		}
	}
	kept.sort((a, b) => a.rating! - b.rating! || compare(a.id, b.id));
	return { kept, rejects };
}

/** Satu koleksi dari kandidat per set; set tanpa puzzle dilewati. */
function buildCollection(
	plan: LichessPlan,
	files: Map<string, RawPuzzle[]>,
	meta: { slug: string; name: string; group: string },
	perSet: number,
	sets: SetRule[],
	buckets: LichessRow[][] | undefined
): { collection: RawCollection; report: CollectionReport } {
	const collection: RawCollection = { ...meta, sets: [] };
	const report: CollectionReport = {
		slug: meta.slug,
		limit: perSet * sets.length,
		candidates: [],
		kept: [],
		rejects: []
	};
	sets.forEach((set, i) => {
		const candidates = buckets?.[i] ?? [];
		const { kept, rejects } = selectPuzzles(plan, candidates, perSet);
		report.candidates.push(candidates.length);
		report.kept.push(kept.length);
		report.rejects.push(...rejects);
		if (kept.length === 0) return;
		const file = `${meta.slug}/${set.set}.jsonl`;
		files.set(file, kept);
		collection.sets.push({
			slug: set.set,
			name: set.name,
			mode: 'solve',
			file,
			count: kept.length
		});
	});
	return { collection, report };
}

/**
 * Koleksi dalam urutan tampil: menurut posisi grupnya di pohon, lalu urutan pembuatannya. Galat bila
 * koleksi menyebut grup yang tidak ada atau sebuah grup tidak berisi koleksi (judul kosong).
 */
function orderCollections(plan: LichessPlan, collections: RawCollection[]): RawCollection[] {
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
	const position = (c: RawCollection) => plan.groupPositions.get(c.group)!;
	return collections
		.map((collection, order) => ({ collection, order }))
		.sort((a, b) => position(a.collection) - position(b.collection) || a.order - b.order)
		.map(({ collection }) => collection);
}

/** Memilih puzzle semua koleksi dari hasil pindai dump. */
export function buildLichess(scan: LichessScan, plan: LichessPlan): LichessBuild {
	const ranked = rankOpenings(scan);
	if (ranked.length < plan.perColour.length) {
		throw new Error(
			`openings.takeTop ${plan.perColour.length}, tetapi hanya ${ranked.length} opening yang punya puzzle`
		);
	}
	const files = new Map<string, RawPuzzle[]>();
	const collections: RawCollection[] = [];
	const reports: CollectionReport[] = [];

	ranked.slice(0, plan.perColour.length).forEach((opening, rank) => {
		const { collection, report } = buildCollection(
			plan,
			files,
			{ slug: opening.slug, name: opening.name, group: plan.openingGroup },
			plan.perColour[rank],
			plan.colours,
			scan.candidates.get(opening.slug)
		);
		reports.push(report);
		if (collection.sets.length === 0) {
			throw new Error(`opening "${opening.slug}": tidak ada kandidatnya yang bisa dikonversi`);
		}
		collections.push(collection);
	});

	for (const phase of phaseCollections(plan)) {
		const { collection, report } = buildCollection(
			plan,
			files,
			{ slug: phase.slug, name: phase.name, group: phase.group },
			phase.perLevel,
			plan.levelSets,
			scan.candidates.get(phase.slug)
		);
		reports.push(report);
		if (collection.sets.length === 0) {
			throw new Error(`koleksi "${phase.slug}": tanpa puzzle; periksa tema-temanya`);
		}
		collections.push(collection);
	}

	return {
		manifest: {
			provider: PROVIDER,
			name: PROVIDER_NAME,
			url: PROVIDER_URL,
			license: PROVIDER_LICENSE,
			groups: plan.groups,
			collections: orderCollections(plan, collections)
		},
		files,
		reports,
		belowCut: ranked.slice(plan.perColour.length, plan.perColour.length + BELOW_CUT)
	};
}
