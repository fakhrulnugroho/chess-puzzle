// Merangkai pembentuk data: baris dump → kandidat → koleksi, sesi, dan pool rush → `static/data/`.
// Murni: tanpa berkas dan tanpa dump, jadi bisa dites dengan baris buatan.

import { buildDataset, type Dataset } from '#lib/puzzle/dataset.ts';
import { buildRushPool, type RushPoolFile } from '#lib/rush/pool.ts';
import { PROVIDER, type DatasetConfig } from './config.ts';
import { buildLichess, LichessScan, type LichessBuild } from './lichess.ts';
import { planLichess, planRush } from './plan.ts';
import type { LichessRow, Reject } from './row.ts';
import { buildRush, RushScan, type RushBuild } from './rush.ts';
import { generateSessions } from './sessions.ts';

export interface BuildResult {
	dataset: Dataset;
	rush: RushPoolFile;
	/** Rincian untuk laporan. */
	lichess: LichessBuild;
	rushBuild: RushBuild;
	rows: number;
	kept: number;
	ignored: number;
	noPhase: number;
	malformed: Reject[];
}

export interface Builder {
	/** Satu baris dump yang terbaca utuh. */
	add(row: LichessRow): void;
	/** Satu baris dump yang tidak terbaca; dihitung dan dilaporkan, tidak menggagalkan build. */
	reject(reject: Reject): void;
	/** Memilih puzzle dan membentuk data; galat bila ada bucket yang kekurangan puzzle. */
	finish(): BuildResult;
}

/** Konfigurasi diperiksa di sini, sebelum satu pun baris dibaca. */
export function createBuilder(config: DatasetConfig): Builder {
	const lichessPlan = planLichess(config.lichess);
	const rushPlan = planRush(config.rush);
	const lichessScan = new LichessScan(lichessPlan);
	const rushScan = new RushScan(rushPlan);
	const malformed: Reject[] = [];
	let rows = 0;

	return {
		add(row) {
			rows++;
			lichessScan.add(row);
			rushScan.add(row);
		},
		reject(reject) {
			rows++;
			malformed.push(reject);
		},
		finish() {
			// Pool rush dipilih lebih dulu supaya bucket yang kurang gagal sebelum yang lain dikerjakan.
			const rushBuild = buildRush(rushScan, rushPlan, config.lichess.version);
			const lichess = buildLichess(lichessScan, lichessPlan);
			const readSet = (file: string) => {
				const puzzles = lichess.files.get(file);
				if (!puzzles) throw new Error(`set ${file} tidak ada`);
				return puzzles;
			};
			const sessions = lichess.manifest.collections.map((collection) =>
				generateSessions(PROVIDER, collection, readSet, config.sessions)
			);
			const dataset = buildDataset({
				manifests: [lichess.manifest],
				readSet: (_provider, file) => readSet(file),
				sessions
			});
			const rush = buildRushPool(rushBuild.manifest, (file) => {
				const puzzles = rushBuild.files.get(file);
				if (!puzzles) throw new Error(`bucket ${file} tidak ada`);
				return puzzles;
			});
			return {
				dataset,
				rush,
				lichess,
				rushBuild,
				rows,
				kept: lichessScan.kept,
				ignored: lichessScan.ignored,
				noPhase: lichessScan.noPhase,
				malformed: [...malformed, ...lichessScan.malformed]
			};
		}
	};
}
