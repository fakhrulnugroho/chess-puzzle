import { describe, expect, it } from 'vitest';
import type { DatasetConfig } from './config.ts';
import { createStockBuilder } from './pipeline.ts';
import { formatStockReport } from './report.ts';
import type { LichessRow } from './row.ts';

/**
 * Konfigurasi kecil: dua band selebar 100 dengan filter berbeda (band 1400 menerima 300 main, band
 * 1500 butuh 1000), satu opening teratas, dan dua koleksi endgame.
 */
const config: DatasetConfig = {
	bands: { rating: { min: 1400, max: 1599 }, width: 100 },
	lichess: {
		version: '2026-01-01',
		sha256: '0'.repeat(64),
		catalogGroups: [
			{ slug: 'opening', name: 'Pembukaan' },
			{ slug: 'middlegame', name: 'Middlegame' },
			{ slug: 'endgame', name: 'Endgame' }
		],
		quality: [
			{
				rating: { min: 1400, max: 1499 },
				maxRatingDeviation: 100,
				minPopularity: 80,
				minPlays: 300
			},
			{
				rating: { min: 1500, max: 1599 },
				maxRatingDeviation: 80,
				minPopularity: 85,
				minPlays: 1000
			}
		],
		openings: {
			group: 'opening',
			sets: {
				white: { set: 'as-white', name: 'Sebagai Putih' },
				black: { set: 'as-black', name: 'Sebagai Hitam' }
			},
			takeTop: 1,
			tiers: [{ from: 1, to: 1, perColourPerBand: 2 }],
			ignore: { generic: ['Kings_Pawn_Game'], rare: [] },
			groups: []
		},
		middlegame: {
			group: 'middlegame',
			list: [{ slug: 'middlegame', name: 'Middlegame', perBand: 1, themes: 'rest' }]
		},
		endgames: {
			group: 'endgame',
			list: [
				{ slug: 'rook-endgame', name: 'Rook Endgame', perBand: 1, themes: ['rookEndgame'] },
				{ slug: 'mixed-endgame', name: 'Mixed Endgame', perBand: 1, themes: 'rest' }
			]
		}
	},
	sessions: { size: 3, minLast: 2 },
	rush: {
		rating: { min: 600, max: 699 },
		bucketWidth: 100,
		ranges: [
			{
				rating: { min: 600, max: 699 },
				perBucket: 1,
				maxRatingDeviation: 100,
				minPopularity: 80,
				minPlays: 300,
				lengths: ['short']
			}
		],
		themeCap: { maxShare: 100, ignore: [] },
		ladders: {
			blitz_3m: [{ rating: { min: 600, max: 699 }, perBucket: 1 }],
			blitz_5m: [{ rating: { min: 600, max: 699 }, perBucket: 1 }],
			survival: [{ rating: { min: 600, max: 699 }, perBucket: 1 }]
		}
	}
};

// Putih jalan di sumber, jadi pemain hitam; sebaliknya untuk `asWhite`.
const WHITE_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';

function row(id: string, over: Partial<LichessRow> = {}): LichessRow {
	return {
		id,
		fen: WHITE_TO_MOVE,
		moves: 'e2e4 e7e5',
		rating: 1550,
		ratingDeviation: 50,
		popularity: 90,
		plays: 2000,
		themes: 'opening short',
		openingTags: 'Sicilian_Defense',
		...over
	};
}

const asWhite = (id: string, over: Partial<LichessRow> = {}) =>
	row(id, { fen: BLACK_TO_MOVE, ...over });
const phase = (id: string, themes: string, rating: number) =>
	row(id, { themes, rating, openingTags: '' });

const rows = [
	// Sicilian: band 1400 satu hitam dan satu putih, band 1500 dua hitam.
	row('s1', { rating: 1450 }),
	asWhite('s2', { rating: 1499 }),
	row('s3'),
	row('s4', { rating: 1500 }),
	// French hanya satu: peringkat 2, di bawah batas takeTop 1.
	asWhite('f1', { openingTags: 'French_Defense' }),
	// 400 main lolos di band 1400 tetapi ditolak di band 1500.
	row('few-ok', { rating: 1420, plays: 400 }),
	row('few-no', { rating: 1520, plays: 400 }),
	// Family yang diabaikan, di luar rentang, dan tanpa fase.
	row('k1', { openingTags: 'Kings_Pawn_Game' }),
	row('lo', { rating: 1399 }),
	row('hi', { rating: 1600 }),
	phase('np', 'short fork', 1550),
	phase('m1', 'middlegame short', 1410),
	phase('m2', 'middlegame long', 1590),
	phase('e1', 'endgame rookEndgame short', 1550),
	phase('e2', 'endgame fork short', 1450)
];

function scan(list: LichessRow[]) {
	const builder = createStockBuilder(config);
	for (const item of list) builder.add(item);
	builder.reject({ id: 'bad', reason: 'rusak' });
	return builder.finish();
}

describe('createStockBuilder', () => {
	const result = scan(rows);

	it('menghitung baris per band dengan filter band itu', () => {
		expect(result.bands).toEqual([1400, 1500]);
		expect(result).toMatchObject({ rows: rows.length + 1, outOfRange: 2 });
		expect(result.malformed).toEqual([{ id: 'bad', reason: 'rusak' }]);
		expect(result.tallies).toEqual([
			{ rows: 5, kept: 5, opening: 3, middlegame: 1, endgame: 1, noPhase: 0, ignored: 0 },
			{ rows: 8, kept: 7, opening: 3, middlegame: 1, endgame: 1, noPhase: 1, ignored: 1 }
		]);
	});

	it('memisahkan opening per band dan warna, dengan peringkat dari semua band', () => {
		expect(result.openings).toEqual([
			{
				slug: 'sicilian-defense',
				name: 'Sicilian Defense',
				tag: 'Sicilian_Defense',
				// [putih, hitam]; few-ok masuk band 1400, few-no tidak.
				counts: [
					[1, 2],
					[0, 2]
				],
				total: 5
			}
		]);
		expect(result.belowCut.map((opening) => [opening.slug, opening.counts])).toEqual([
			[
				'french-defense',
				[
					[0, 0],
					[1, 0]
				]
			]
		]);
	});

	it('memasukkan middlegame dan endgame ke koleksinya dalam urutan konfigurasi', () => {
		expect(result.phases).toEqual([
			{
				slug: 'middlegame',
				group: 'middlegame',
				counts: [1, 1],
				total: 2,
				merged: [false, false]
			},
			{
				slug: 'rook-endgame',
				group: 'endgame',
				counts: [0, 1],
				total: 1,
				merged: [false, false]
			},
			{
				slug: 'mixed-endgame',
				group: 'endgame',
				counts: [1, 0],
				total: 1,
				merged: [false, false]
			}
		]);
	});

	it('menolak konfigurasi band yang salah sebelum dump dibaca', () => {
		const broken = structuredClone(config);
		broken.lichess.quality[1].rating.min = 1450;

		expect(() => createStockBuilder(broken)).toThrow('quality[1].rating 1450-1599 tumpang tindih');
	});
});

describe('formatStockReport', () => {
	it('mencetak ringkasan band, tabel opening per warna, dan koleksi fase', () => {
		const text = formatStockReport(scan(rows)).join('\n');

		expect(text).toContain('di luar rentang band 2');
		expect(text).toMatch(/OPENING PUTIH\s+1400\s+1500\s+TOTAL/);
		expect(text).toMatch(/1\s+sicilian-defense\s+1\s+0\s+1/);
		expect(text).toMatch(/1\s+sicilian-defense\s+2\s+2\s+4/);
		expect(text).toMatch(/french-defense\s+1\s+0\s+French_Defense/);
		expect(text).toMatch(/mixed-endgame\s+1\s+0\s+1/);
	});

	it('menandai stok koleksi theme di bawah minPerBand dengan kurung', () => {
		const themed = structuredClone(config);
		themed.lichess.middlegame = {
			group: 'middlegame',
			minPerBand: 2,
			list: [
				{ slug: 'garpu', name: 'Garpu', perBand: 2, themes: ['fork'] },
				{ slug: 'middlegame', name: 'Middlegame', perBand: 1, themes: 'rest' }
			]
		};
		const builder = createStockBuilder(themed);
		for (const item of [
			...rows,
			phase('g1', 'middlegame fork short', 1420),
			phase('g2', 'middlegame fork short', 1520),
			phase('g3', 'middlegame fork pin short', 1530)
		]) {
			builder.add(item);
		}
		const result = builder.finish();

		expect(result.phases[0]).toMatchObject({
			slug: 'garpu',
			counts: [1, 2],
			merged: [true, false]
		});
		expect(result.phases[1].merged).toEqual([false, false]);
		expect(formatStockReport(result).join('\n')).toMatch(/garpu\s+\(1\)\s+2\s+3/);
	});
});
