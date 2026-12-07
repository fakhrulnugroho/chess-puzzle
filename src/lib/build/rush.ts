// Pool Puzzle Rush: bucket rating selebar `bucketWidth`, masing-masing berisi `perBucket` puzzle yang
// lolos filter rentangnya, dengan batas jumlah puzzle per tema.

import type { RushPuzzle } from '#lib/api/puzzle-rush.ts';
import type { RawRushManifest } from '#lib/rush/pool.ts';
import { SOURCE } from './config.ts';
import { ConvertError, convertLichessPuzzle } from './convert.ts';
import {
	accepts,
	bucketName,
	bucketOf,
	countedThemes,
	type RushBucketPlan,
	type RushPlan
} from './plan.ts';
import { better, compare, fields, type LichessRow, type Reject } from './row.ts';

/** Nilai `source` di `rush.json`. */
const RUSH_SOURCE = 'lichess';

/** Path berkas sebuah bucket; rating diberi nol di depan supaya berkas terurut menurut rating. */
export function bucketFile(bucket: RushBucketPlan): string {
	const pad = (n: number) => String(n).padStart(4, '0');
	return `buckets/${pad(bucket.rating.min)}-${pad(bucket.rating.max)}.jsonl`;
}

/** Menyimpan kandidat tiap bucket selagi dump dibaca. */
export class RushScan {
	readonly candidates: LichessRow[][];
	private readonly plan: RushPlan;

	constructor(plan: RushPlan) {
		this.plan = plan;
		this.candidates = plan.buckets.map(() => []);
	}

	add(row: LichessRow) {
		const index = bucketOf(this.plan, row.rating);
		if (index === null || !accepts(this.plan.buckets[index], row)) return;
		this.candidates[index].push(row);
	}
}

export interface RushBucketReport {
	name: string;
	quota: number;
	candidates: number;
	/** Kandidat yang dilewati karena sebuah temanya sudah penuh. */
	overCap: number;
	kept: number;
	rejects: Reject[];
	/** Tema yang dihitung, terbanyak dulu. */
	themes: [string, number][];
}

export interface RushBuild {
	manifest: RawRushManifest;
	/** Isi tiap bucket, menurut `file` di manifest. */
	files: Map<string, RushPuzzle[]>;
	reports: RushBucketReport[];
}

/**
 * Mengambil kandidat menurut urutan seleksi sampai jatah bucket terpenuhi. Kandidat dilewati bila
 * salah satu temanya sudah sebanyak batasnya, dan diganti berikutnya bila gagal konversi. Galat,
 * dengan menyebut tiap bucket yang kurang, bila ada bucket yang tidak bisa dipenuhi.
 */
export function buildRush(scan: RushScan, plan: RushPlan, version: string): RushBuild {
	const files = new Map<string, RushPuzzle[]>();
	const reports: RushBucketReport[] = [];
	const short: string[] = [];

	plan.buckets.forEach((bucket, index) => {
		const candidates = scan.candidates[index].sort(better);
		scan.candidates[index] = []; // lepaskan kandidat begitu terpilih
		const counts = new Map<string, number>();
		const kept: RushPuzzle[] = [];
		const report: RushBucketReport = {
			name: bucketName(bucket.rating),
			quota: bucket.quota,
			candidates: candidates.length,
			overCap: 0,
			kept: 0,
			rejects: [],
			themes: []
		};
		for (const row of candidates) {
			if (kept.length === bucket.quota) break;
			const themes = countedThemes(plan, row.themes);
			if (themes.some((theme) => (counts.get(theme) ?? 0) >= bucket.themeCap)) {
				report.overCap++;
				continue;
			}
			try {
				const puzzle = convertLichessPuzzle(row.id, row.fen, fields(row.moves), 0, row.rating);
				kept.push({ id: puzzle.id, fen: puzzle.fen, moves: puzzle.moves, rating: puzzle.rating });
			} catch (error) {
				if (!(error instanceof ConvertError)) throw error;
				report.rejects.push({ id: row.id, reason: error.message });
				continue;
			}
			for (const theme of themes) counts.set(theme, (counts.get(theme) ?? 0) + 1);
		}
		kept.sort((a, b) => a.rating - b.rating || compare(a.id, b.id));
		report.kept = kept.length;
		report.themes = [...counts].sort((a, b) => b[1] - a[1] || compare(a[0], b[0]));
		reports.push(report);
		if (kept.length < bucket.quota) {
			short.push(
				`bucket ${report.name}: ${kept.length} dari ${report.candidates} kandidat terambil ` +
					`(${report.overCap} melewati batas tema, ${report.rejects.length} gagal konversi), jatahnya ${bucket.quota}`
			);
		}
		files.set(bucketFile(bucket), kept);
	});
	if (short.length > 0) {
		throw new Error(
			`puzzle tidak cukup; longgarkan filter, lengths, atau batas tema bucket, atau turunkan perBucket:\n${short.join('\n')}`
		);
	}

	const manifest: RawRushManifest = {
		source: RUSH_SOURCE,
		name: SOURCE.name,
		url: SOURCE.url,
		license: SOURCE.license,
		upstream_version: version,
		bucket_width: plan.width,
		buckets: plan.buckets.map((bucket) => ({
			rating: bucket.rating,
			file: bucketFile(bucket),
			count: bucket.quota
		})),
		ladders: Object.fromEntries(
			Object.entries(plan.ladders).map(([mode, steps]) => [
				mode,
				steps.map((step) => ({ rating: plan.buckets[step.bucket].rating, count: step.count }))
			])
		)
	};
	return { manifest, files, reports };
}
