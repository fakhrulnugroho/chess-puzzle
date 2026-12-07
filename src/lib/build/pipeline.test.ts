import { describe, expect, it } from 'vitest';
import type { DatasetConfig } from './config.ts';
import { createBuilder } from './pipeline.ts';
import { formatReport } from './report.ts';
import type { LichessRow } from './row.ts';

/** Konfigurasi kecil: satu opening teratas, dua level, dua bucket rush selebar 100. */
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
				rating: { min: 1400, max: 1599 },
				maxRatingDeviation: 80,
				minPopularity: 85,
				minPlays: 1000
			}
		],
		keepOnly: {
			rating: { min: 1500, max: 1599 },
			maxRatingDeviation: 80,
			minPopularity: 85,
			minPlays: 1000
		},
		levels: [
			{ set: 'level-1', name: 'Level 1', rating: { min: 1500, max: 1549 } },
			{ set: 'level-2', name: 'Level 2', rating: { min: 1550, max: 1599 } }
		],
		openings: {
			group: 'opening',
			sets: {
				white: { set: 'as-white', name: 'Sebagai Putih' },
				black: { set: 'as-black', name: 'Sebagai Hitam' }
			},
			takeTop: 1,
			tiers: [{ from: 1, to: 1, perColour: 2 }],
			ignore: { generic: ['Kings_Pawn_Game'], rare: [] },
			groups: []
		},
		middlegame: { group: 'middlegame', slug: 'middlegame', name: 'Middlegame', perLevel: 2 },
		endgames: {
			group: 'endgame',
			list: [
				{ slug: 'rook-endgame', name: 'Rook Endgame', perLevel: 1, themes: ['rookEndgame'] },
				{ slug: 'mixed-endgame', name: 'Mixed Endgame', perLevel: 1, themes: 'rest' }
			]
		}
	},
	sessions: { size: 3, minLast: 2 },
	rush: {
		rating: { min: 600, max: 799 },
		bucketWidth: 100,
		ranges: [
			{
				rating: { min: 600, max: 799 },
				perBucket: 2,
				maxRatingDeviation: 100,
				minPopularity: 80,
				minPlays: 300,
				lengths: ['short']
			}
		],
		themeCap: { maxShare: 50, ignore: ['short', 'long', 'middlegame'] },
		ladders: {
			blitz_3m: [{ rating: { min: 600, max: 799 }, perBucket: 1 }],
			blitz_5m: [{ rating: { min: 600, max: 799 }, perBucket: 1 }],
			survival: [{ rating: { min: 600, max: 799 }, perBucket: 2 }]
		}
	}
};

// Putih jalan di sumber: langkah lawan e2e4, jawaban pemain (hitam) e7e5.
const WHITE_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// Hitam jalan di sumber: langkah lawan e7e5, jawaban pemain (putih) e2e4.
const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';

function row(id: string, over: Partial<LichessRow> = {}): LichessRow {
	return {
		id,
		fen: WHITE_TO_MOVE,
		moves: 'e2e4 e7e5',
		rating: 1500,
		ratingDeviation: 50,
		popularity: 90,
		plays: 2000,
		themes: 'opening short',
		openingTags: 'Sicilian_Defense',
		...over
	};
}

const asWhite = (id: string, over: Partial<LichessRow> = {}) =>
	row(id, { fen: BLACK_TO_MOVE, moves: 'e7e5 e2e4', ...over });

const rush = (id: string, rating: number, popularity: number, themes: string) =>
	row(id, { rating, popularity, plays: 500, ratingDeviation: 90, themes, openingTags: '' });

const lichessRows = [
	// Sicilian: 3 kandidat hitam (jatah 2) dan 2 kandidat putih.
	row('s1', { rating: 1510 }),
	row('s2', { rating: 1520, popularity: 95 }),
	row('s3', { rating: 1530, popularity: 95, plays: 3000 }),
	asWhite('w1', { rating: 1540 }),
	asWhite('w2', { rating: 1560 }),
	// French hanya satu kandidat: peringkat 2, di bawah batas takeTop 1.
	row('f1', { rating: 1500, openingTags: 'French_Defense' }),
	// Family yang diabaikan, dan baris yang tidak lolos filter.
	row('k1', { openingTags: 'Kings_Pawn_Game' }),
	row('low', { popularity: 10 }),
	row('few', { plays: 999 }),
	// Middlegame: level 1 punya 3 kandidat (jatah 2), level 2 satu.
	row('m1', { themes: 'middlegame short', rating: 1500, openingTags: '' }),
	row('m2', { themes: 'middlegame short', rating: 1510, popularity: 99, openingTags: '' }),
	row('m3', { themes: 'middlegame short', rating: 1520, popularity: 95, openingTags: '' }),
	row('m4', { themes: 'middlegame long', rating: 1580, openingTags: '' }),
	// Endgame: rook diklaim koleksinya, sisanya jatuh ke mixed.
	row('e1', { themes: 'endgame rookEndgame short', rating: 1500, openingTags: '' }),
	row('e2', { themes: 'endgame fork short', rating: 1560, openingTags: '' })
];

const rushRows = [
	// Bucket 600-699: r2 dilewati karena tema fork sudah penuh (batas 1), r3 menggantikannya.
	rush('r1', 610, 99, 'short fork'),
	rush('r2', 620, 98, 'short fork'),
	rush('r3', 630, 97, 'short pin'),
	rush('rlong', 640, 99, 'long skewer'),
	rush('r4', 710, 90, 'short mate'),
	rush('r5', 720, 91, 'short skewer')
];

function build(rows: LichessRow[]) {
	const builder = createBuilder(config);
	for (const item of rows) builder.add(item);
	return builder.finish();
}

describe('createBuilder', () => {
	const result = build([...lichessRows, ...rushRows]);

	it('menghitung baris, yang lolos filter, dan yang diabaikan', () => {
		expect(result).toMatchObject({
			rows: lichessRows.length + rushRows.length,
			kept: 13,
			ignored: 1,
			noPhase: 0
		});
	});

	it('mengurutkan koleksi menurut grup, lalu urutan pembuatannya', () => {
		expect(result.dataset.catalog.collections.map((c) => c.collection)).toEqual([
			'sicilian-defense',
			'middlegame',
			'rook-endgame',
			'mixed-endgame'
		]);
		expect(result.dataset.catalog.source.name).toBe('Lichess');
	});

	it('mengambil opening teratas menurut jumlah kandidat, per warna menurut urutan seleksi', () => {
		const sicilian = result.lichess.manifest.collections[0];

		expect(sicilian.sets.map((s) => [s.slug, s.count])).toEqual([
			['as-white', 2],
			['as-black', 2]
		]);
		// Hitam: s3 (populer, paling banyak dimainkan) dan s2 terpilih, s1 tidak; ditulis urut rating.
		expect(result.lichess.files.get('sicilian-defense/as-black.jsonl')).toEqual([
			{
				id: 'lichess:s2',
				fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
				moves: ['e7e5'],
				difficulty: 1,
				rating: 1520
			},
			expect.objectContaining({ id: 'lichess:s3', rating: 1530 })
		]);
		expect(result.lichess.files.get('sicilian-defense/as-white.jsonl')).toEqual([
			expect.objectContaining({ id: 'lichess:w1', difficulty: 1 }),
			// 1560 ada di level 2.
			expect.objectContaining({ id: 'lichess:w2', difficulty: 2 })
		]);
	});

	it('mencantumkan opening di bawah batas takeTop di laporan', () => {
		expect(result.lichess.belowCut).toMatchObject([
			{ slug: 'french-defense', perColour: [0, 1], total: 1, tag: 'French_Defense' }
		]);
		expect(formatReport(result).join('\n')).toContain('french-defense');
	});

	it('mengambil middlegame dan endgame per level', () => {
		const { files } = result.lichess;

		expect(files.get('middlegame/level-1.jsonl')?.map((p) => p.id)).toEqual([
			'lichess:m2',
			'lichess:m3'
		]);
		expect(files.get('middlegame/level-2.jsonl')?.map((p) => p.id)).toEqual(['lichess:m4']);
		expect(files.get('rook-endgame/level-1.jsonl')?.map((p) => p.id)).toEqual(['lichess:e1']);
		expect(files.has('rook-endgame/level-2.jsonl')).toBe(false);
		expect(files.get('mixed-endgame/level-2.jsonl')?.map((p) => p.id)).toEqual(['lichess:e2']);
	});

	it('membagi tiap koleksi ke sesi menurut rating dan menggabung sisa kecil', () => {
		const [sicilian, middlegame] = result.dataset.catalog.collections;

		// 4 puzzle, size 3: sisa 1 kurang dari minLast 2, jadi digabung ke satu sesi.
		expect(sicilian.sessions).toEqual([
			{ number: 1, count: 4, rating_min: 1520, rating_max: 1560 }
		]);
		expect(middlegame.sessions).toEqual([
			{ number: 1, count: 3, rating_min: 1510, rating_max: 1580 }
		]);
		expect(result.dataset.collections[0].sessions[0].map((p) => [p.id, p.set])).toEqual([
			['lichess:s2', 'as-black'],
			['lichess:s3', 'as-black'],
			['lichess:w1', 'as-white'],
			['lichess:w2', 'as-white']
		]);
	});

	it('membentuk pool rush dengan batas tema dan urutan rating', () => {
		const [low, high] = result.rush.buckets;

		expect(low.puzzles.map((p) => p.id)).toEqual(['lichess:r1', 'lichess:r3']);
		expect(high.puzzles.map((p) => p.id)).toEqual(['lichess:r4', 'lichess:r5']);
		expect(result.rushBuild.reports[0]).toMatchObject({
			name: '600-699',
			candidates: 3,
			overCap: 1,
			kept: 2
		});
		expect(result.rush.upstream_version).toBe('2026-01-01');
		expect(result.rush.ladders).toEqual({
			blitz_3m: [
				{ bucket: 0, count: 1 },
				{ bucket: 1, count: 1 }
			],
			blitz_5m: [
				{ bucket: 0, count: 1 },
				{ bucket: 1, count: 1 }
			],
			survival: [
				{ bucket: 0, count: 2 },
				{ bucket: 1, count: 2 }
			]
		});
	});

	it('menyertakan baris rusak di hitungan dan laporan', () => {
		const builder = createBuilder(config);
		for (const item of [...lichessRows, ...rushRows]) builder.add(item);
		builder.reject({ id: 'rusak', reason: 'kolom Rating: "x" bukan bilangan bulat' });
		const withBroken = builder.finish();

		expect(withBroken.rows).toBe(result.rows + 1);
		expect(withBroken.malformed).toEqual([
			{ id: 'rusak', reason: 'kolom Rating: "x" bukan bilangan bulat' }
		]);
		expect(formatReport(withBroken, true).join('\n')).toContain('rusak: kolom Rating');
	});
});

describe('kegagalan', () => {
	it('menolak bucket rush yang kekurangan puzzle dengan menyebut bucket-nya', () => {
		expect(() => build([...lichessRows, ...rushRows.slice(0, 4)])).toThrow(
			/bucket 700-799: 0 dari 0/
		);
	});

	it('menolak bucket yang hanya terisi sebagian karena batas tema', () => {
		const fork = [rush('a', 610, 99, 'short fork'), rush('b', 620, 98, 'short fork')];

		expect(() => build([...lichessRows, ...fork, rushRows[4], rushRows[5]])).toThrow(
			/bucket 600-699: 1 dari 2 kandidat terambil \(1 melewati batas tema/
		);
	});

	it('menolak bila opening yang punya puzzle kurang dari takeTop', () => {
		const rows = lichessRows.filter((r) => !r.themes.startsWith('opening'));

		expect(() => build([...rows, ...rushRows])).toThrow('hanya 0 opening yang punya puzzle');
	});

	it('menolak koleksi middlegame tanpa puzzle', () => {
		const rows = lichessRows.filter((r) => !r.themes.startsWith('middlegame'));

		expect(() => build([...rows, ...rushRows])).toThrow('koleksi "middlegame": tanpa puzzle');
	});

	it('menolak opening dari tag family yang slug-nya bentrok dengan koleksi lain', () => {
		const clash = row('x', { openingTags: 'Middlegame' });

		expect(() => build([...lichessRows, clash, ...rushRows])).toThrow('slug milik middlegame');
	});

	it('menolak konfigurasi yang salah sebelum membaca satu baris pun', () => {
		const broken = structuredClone(config);
		broken.lichess.levels[1].rating.min = 1560;

		expect(() => createBuilder(broken)).toThrow('levels[1].rating.min');
	});

	it('mengganti puzzle yang gagal dikonversi dengan kandidat berikutnya', () => {
		// s3 punya langkah pemain ilegal; sebagai kandidat paling populer ia ditolak dan s1 menggantikannya.
		const rows = lichessRows.map((r) => (r.id === 's3' ? { ...r, moves: 'e2e4 e7e3' } : r));
		const result = build([...rows, ...rushRows]);

		expect(result.lichess.files.get('sicilian-defense/as-black.jsonl')?.map((p) => p.id)).toEqual([
			'lichess:s1',
			'lichess:s2'
		]);
		expect(result.lichess.reports[0].rejects).toEqual([
			{ id: 's3', reason: expect.stringContaining('tidak legal') as string }
		]);
	});
});
