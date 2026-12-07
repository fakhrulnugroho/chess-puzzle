// Merangkai pembentuk data: baris dump → kandidat per band → koleksi, sesi, dan pool rush →
// `static/data/`. Tanpa membaca berkas dan tanpa dump, jadi bisa dites dengan baris buatan.

import { createHash } from 'node:crypto';
import { buildBandDataset, type BandDataset } from '#lib/puzzle/band-dataset.ts';
import { buildRushPool, type RushPoolFile } from '#lib/rush/pool.ts';
import { SOURCE, type DatasetConfig } from './config.ts';
import { buildLichess, LichessScan, type BandTally, type LichessBuild } from './lichess.ts';
import { planLichess, planRush } from './plan.ts';
import type { LichessRow, Reject } from './row.ts';
import { buildRush, RushScan, type RushBuild } from './rush.ts';
import { checkSessionRules, generateSessions } from './sessions.ts';
import { buildStock, type StockResult } from './stock.ts';

/** Panjang sidik jari isi berkas band di namanya. */
const HASH_LENGTH = 8;

/** Sidik jari pendek isi berkas, untuk nama berkas band. */
export function contentHash(text: string): string {
	return createHash('sha256').update(text).digest('hex').slice(0, HASH_LENGTH);
}

export interface BuildResult {
	dataset: BandDataset;
	rush: RushPoolFile;
	/** Rincian untuk laporan. */
	lichess: LichessBuild;
	rushBuild: RushBuild;
	/** Kunci band, searah dengan `tallies` dan hitungan per band di laporan. */
	bands: number[];
	tallies: BandTally[];
	outOfRange: number;
	rows: number;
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

/** Memeriksa seluruh konfigurasi; dipanggil sebelum satu pun baris dibaca. */
function plan(config: DatasetConfig) {
	const lichess = planLichess(config.lichess, config.bands);
	const rush = planRush(config.rush);
	checkSessionRules(config.sessions);
	return { lichess, rush };
}

export function createBuilder(config: DatasetConfig): Builder {
	const plans = plan(config);
	const lichessScan = new LichessScan(plans.lichess);
	const rushScan = new RushScan(plans.rush);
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
			const rushBuild = buildRush(rushScan, plans.rush, config.lichess.version);
			const lichess = buildLichess(lichessScan, plans.lichess);
			const dataset = buildBandDataset({
				source: SOURCE,
				groups: plans.lichess.groups,
				bands: plans.lichess.bands.bands.map((band) => ({ band: band.key, rating: band.rating })),
				collections: lichess.collections.map((collection) => ({
					slug: collection.slug,
					name: collection.name,
					group: collection.group,
					bands: collection.bands.map(({ band, puzzles }) => ({
						band,
						sessions: generateSessions(`${collection.slug} band ${band}`, puzzles, config.sessions)
					}))
				})),
				hash: contentHash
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
				bands: plans.lichess.bands.bands.map((band) => band.key),
				tallies: lichessScan.tallies,
				outOfRange: lichessScan.outOfRange,
				rows,
				malformed: [...malformed, ...lichessScan.malformed]
			};
		}
	};
}

export interface StockBuilder {
	add(row: LichessRow): void;
	reject(reject: Reject): void;
	/** Menyusun stok per koleksi dan band; tidak memilih puzzle dan tidak membentuk data. */
	finish(): StockResult;
}

/**
 * Pemindai stok untuk `build-data --report-only`. Seluruh konfigurasi tetap diperiksa, supaya
 * konfigurasi yang salah gagal sebelum dump dibaca.
 */
export function createStockBuilder(config: DatasetConfig): StockBuilder {
	const plans = plan(config);
	const scan = new LichessScan(plans.lichess);
	const rejected: Reject[] = [];
	let rows = 0;

	return {
		add(row) {
			rows++;
			scan.add(row);
		},
		reject(reject) {
			rows++;
			rejected.push(reject);
		},
		finish: () => buildStock(scan, plans.lichess, rows, rejected)
	};
}
