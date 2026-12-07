import { describe, expect, it } from 'vitest';
import type { BandFile } from '#lib/puzzle/band-dataset.ts';
import type { DatasetConfig } from './config.ts';
import { contentHash, createBuilder, type BuildResult } from './pipeline.ts';
import { formatReport } from './report.ts';
import type { LichessRow } from './row.ts';

/** Konfigurasi kecil: dua band selebar 100, satu opening teratas, dua bucket rush selebar 100. */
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
			list: [{ slug: 'middlegame', name: 'Middlegame', perBand: 2, themes: 'rest' }]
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

const phase = (id: string, themes: string, rating: number, over: Partial<LichessRow> = {}) =>
	row(id, { themes, rating, openingTags: '', ...over });

const rush = (id: string, rating: number, popularity: number, themes: string) =>
	row(id, { rating, popularity, plays: 500, ratingDeviation: 90, themes, openingTags: '' });

const lichessRows = [
	// Sicilian band 1500: 3 kandidat hitam (jatah 2) dan 1 putih; band 1400: 1 putih.
	row('s1', { rating: 1510 }),
	row('s2', { rating: 1520, popularity: 95 }),
	row('s3', { rating: 1530, popularity: 95, plays: 3000 }),
	asWhite('w1', { rating: 1540 }),
	asWhite('w2', { rating: 1460 }),
	// French hanya satu kandidat: peringkat 2, di bawah batas takeTop 1.
	row('f1', { rating: 1500, openingTags: 'French_Defense' }),
	// Family yang diabaikan, dan baris yang tidak lolos filter.
	row('k1', { openingTags: 'Kings_Pawn_Game' }),
	row('low', { popularity: 10 }),
	row('few', { plays: 999 }),
	// Middlegame band 1500: 3 kandidat (jatah 2); band 1400: satu.
	phase('m1', 'middlegame short', 1500),
	phase('m2', 'middlegame short', 1510, { popularity: 99 }),
	phase('m3', 'middlegame short', 1520, { popularity: 95 }),
	phase('m4', 'middlegame long', 1480),
	// Endgame: rook diklaim koleksinya, sisanya jatuh ke mixed.
	phase('e1', 'endgame rookEndgame short', 1500),
	phase('e2', 'endgame fork short', 1460)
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

/** Isi berkas sebuah band. */
function bandFile(result: BuildResult, band: number): BandFile {
	const entry = result.dataset.catalog.bands.find((b) => b.band === band)!;
	const file = result.dataset.files.find((f) => f.path === entry.file)!;
	return JSON.parse(file.text) as BandFile;
}

/** Id puzzle tiap sesi sebuah koleksi di satu band. */
function sessionIds(result: BuildResult, band: number, collection: string) {
	const found = bandFile(result, band).collections.find((c) => c.collection === collection);
	return found?.sessions.map((session) => session.map((p) => p.id));
}

describe('createBuilder', () => {
	const result = build([...lichessRows, ...rushRows]);

	it('menghitung baris per band, yang lolos filter, dan yang diabaikan', () => {
		expect(result.rows).toBe(lichessRows.length + rushRows.length);
		// Baris rush di bawah 1400 di luar semua band.
		expect(result.outOfRange).toBe(rushRows.length);
		expect(result.bands).toEqual([1400, 1500]);
		expect(result.tallies).toEqual([
			{ rows: 3, kept: 3, opening: 1, middlegame: 1, endgame: 1, noPhase: 0, ignored: 0 },
			{ rows: 12, kept: 10, opening: 5, middlegame: 3, endgame: 1, noPhase: 0, ignored: 1 }
		]);
	});

	it('mengurutkan koleksi menurut grup, dengan band yang berisi puzzle saja', () => {
		const { catalog } = result.dataset;

		expect(catalog.version).toBe(3);
		expect(catalog.source.name).toBe('Lichess');
		expect(catalog.collections).toEqual([
			{
				collection: 'sicilian-defense',
				name: 'Sicilian Defense',
				group: 'opening',
				bands: [
					{ band: 1400, sessions: 1, total: 1 },
					{ band: 1500, sessions: 1, total: 3 }
				]
			},
			{
				collection: 'middlegame',
				name: 'Middlegame',
				group: 'middlegame',
				bands: [
					{ band: 1400, sessions: 1, total: 1 },
					{ band: 1500, sessions: 1, total: 2 }
				]
			},
			{
				collection: 'rook-endgame',
				name: 'Rook Endgame',
				group: 'endgame',
				bands: [{ band: 1500, sessions: 1, total: 1 }]
			},
			{
				collection: 'mixed-endgame',
				name: 'Mixed Endgame',
				group: 'endgame',
				bands: [{ band: 1400, sessions: 1, total: 1 }]
			}
		]);
	});

	it('mengambil opening per band dan warna menurut urutan seleksi, sesi urut rating', () => {
		// Hitam band 1500: s3 (populer, paling banyak dimainkan) dan s2 terpilih, s1 tidak.
		expect(sessionIds(result, 1500, 'sicilian-defense')).toEqual([
			['lichess:s2', 'lichess:s3', 'lichess:w1']
		]);
		expect(sessionIds(result, 1400, 'sicilian-defense')).toEqual([['lichess:w2']]);
		expect(bandFile(result, 1500).collections[0].sessions[0][0]).toEqual({
			id: 'lichess:s2',
			fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
			moves: ['e7e5'],
			set: 'as-black',
			rating: 1520
		});
		expect(bandFile(result, 1400).collections[0].sessions[0][0].set).toBe('as-white');
	});

	it('mengambil middlegame dan endgame per band dengan set "all"', () => {
		expect(sessionIds(result, 1500, 'middlegame')).toEqual([['lichess:m2', 'lichess:m3']]);
		expect(sessionIds(result, 1400, 'middlegame')).toEqual([['lichess:m4']]);
		expect(sessionIds(result, 1500, 'rook-endgame')).toEqual([['lichess:e1']]);
		expect(sessionIds(result, 1400, 'rook-endgame')).toBeUndefined();
		expect(sessionIds(result, 1400, 'mixed-endgame')).toEqual([['lichess:e2']]);
		expect(
			bandFile(result, 1400).collections.flatMap((c) => c.sessions.flat().map((p) => p.set))
		).toEqual(['as-white', 'all', 'all']);
	});

	it('menamai berkas band dari isinya dan mencatat ukurannya di katalog', () => {
		const [low, high] = result.dataset.catalog.bands;
		const text = result.dataset.files[0].text;

		expect(low).toEqual({
			band: 1400,
			rating_min: 1400,
			rating_max: 1499,
			file: `bands/1400.${contentHash(text)}.json`,
			bytes: new TextEncoder().encode(text).length,
			total: 3
		});
		expect(high).toMatchObject({ band: 1500, rating_max: 1599, total: 6 });
		expect(contentHash(text)).toMatch(/^[0-9a-f]{8}$/);
	});

	it('menghasilkan berkas yang sama untuk masukan yang sama', () => {
		const again = build([...lichessRows, ...rushRows]);

		expect(again.dataset).toEqual(result.dataset);
	});

	it('mencantumkan opening di bawah batas takeTop dan berkas band di laporan', () => {
		expect(result.lichess.belowCut).toMatchObject([
			{
				slug: 'french-defense',
				counts: [
					[0, 0],
					[0, 1]
				],
				total: 1,
				tag: 'French_Defense'
			}
		]);
		const text = formatReport(result).join('\n');
		expect(text).toContain('french-defense');
		expect(text).toContain(result.dataset.catalog.bands[0].file);
		expect(text).toMatch(/sicilian-defense\s+4\s+1\s+3\s+4\s+0/);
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

describe('koleksi theme middlegame', () => {
	/** Garpu punya koleksi sendiri di subgrup, dengan ambang stok 2 per band. */
	const themed = structuredClone(config);
	themed.lichess.catalogGroups[1].children = [{ slug: 'taktik', name: 'Taktik' }];
	themed.lichess.middlegame = {
		group: 'middlegame',
		minPerBand: 2,
		list: [
			{
				slug: 'garpu',
				name: 'Garpu',
				perBand: 2,
				themes: ['fork'],
				group: 'middlegame.taktik'
			},
			{ slug: 'middlegame', name: 'Cari Langkah Terbaik', perBand: 3, themes: 'rest' }
		]
	};
	// Band 1500: dua garpu (memenuhi ambang); band 1400: satu garpu (di bawah ambang).
	const forks = [
		phase('f1', 'middlegame fork short', 1540),
		phase('f2', 'middlegame fork pin short', 1530),
		phase('f3', 'middlegame fork short', 1450)
	];

	function buildThemed(rows: LichessRow[]) {
		const builder = createBuilder(themed);
		for (const item of rows) builder.add(item);
		return builder.finish();
	}

	const result = buildThemed([...lichessRows, ...forks, ...rushRows]);

	it('memasukkan puzzle bertheme ke koleksinya dan sisanya ke koleksi sisa', () => {
		expect(sessionIds(result, 1500, 'garpu')).toEqual([['lichess:f2', 'lichess:f1']]);
		expect(sessionIds(result, 1500, 'middlegame')).toEqual([
			['lichess:m1', 'lichess:m2', 'lichess:m3']
		]);
	});

	it('memindah stok di bawah ambang ke koleksi sisa di band yang sama', () => {
		expect(sessionIds(result, 1400, 'garpu')).toBeUndefined();
		expect(sessionIds(result, 1400, 'middlegame')).toEqual([['lichess:f3', 'lichess:m4']]);
		expect(result.lichess.reports.find((r) => r.slug === 'garpu')).toMatchObject({
			kept: [0, 2],
			merged: 1
		});
		expect(formatReport(result).join('\n')).toMatch(/garpu\s+2\s+0\s+2\s+2\s+0\s+1/);
	});

	it('menaruh koleksi yang langsung di grup fase sebelum koleksi subgrupnya', () => {
		const order = result.dataset.catalog.collections.map((c) => [c.collection, c.group]);

		expect(order.slice(1, 3)).toEqual([
			['middlegame', 'middlegame'],
			['garpu', 'middlegame.taktik']
		]);
	});

	it('tidak mengubah isi endgame', () => {
		expect(sessionIds(result, 1500, 'rook-endgame')).toEqual([['lichess:e1']]);
		expect(sessionIds(result, 1400, 'mixed-endgame')).toEqual([['lichess:e2']]);
	});

	it('menolak koleksi theme yang di semua band di bawah ambang', () => {
		expect(() => buildThemed([...lichessRows, forks[0], ...rushRows])).toThrow(
			'koleksi "garpu": tanpa puzzle'
		);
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
		const bands = structuredClone(config);
		bands.bands.width = 300;
		expect(() => createBuilder(bands)).toThrow('bukan kelipatan bands.width 300');

		const sessions = structuredClone(config);
		sessions.sessions.size = 0;
		expect(() => createBuilder(sessions)).toThrow('sessions.size minimal 1');
	});

	it('mengganti puzzle yang gagal dikonversi dengan kandidat berikutnya', () => {
		// s3 punya langkah pemain ilegal; sebagai kandidat paling populer ia ditolak dan s1 menggantikannya.
		const rows = lichessRows.map((r) => (r.id === 's3' ? { ...r, moves: 'e2e4 e7e3' } : r));
		const result = build([...rows, ...rushRows]);

		expect(sessionIds(result, 1500, 'sicilian-defense')).toEqual([
			['lichess:s1', 'lichess:s2', 'lichess:w1']
		]);
		expect(result.lichess.reports[0].rejects).toEqual([
			{ id: 's3', reason: expect.stringContaining('tidak legal') as string }
		]);
	});
});
