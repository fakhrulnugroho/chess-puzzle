import { describe, expect, it } from 'vitest';
import type { KeepFilter } from './config.ts';
import {
	BLACK,
	WHITE,
	better,
	colourOf,
	compare,
	createRowParser,
	fields,
	keep,
	phaseOf,
	RowError,
	slugify,
	type LichessRow
} from './row.ts';

const HEADER =
	'PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate';

function row(over: Partial<LichessRow> = {}): LichessRow {
	return {
		id: 'a',
		fen: '',
		moves: '',
		rating: 1600,
		ratingDeviation: 50,
		popularity: 90,
		plays: 2000,
		themes: '',
		openingTags: '',
		...over
	};
}

describe('createRowParser', () => {
	it('membaca kolom menurut nama dan mengabaikan kolom tambahan', () => {
		const parse = createRowParser(HEADER);

		expect(
			parse('0008,fen x,e2e4 e7e5,1819,77,95,10446,crushing long,https://x,Italian_Game,')
		).toEqual({
			id: '0008',
			fen: 'fen x',
			moves: 'e2e4 e7e5',
			rating: 1819,
			ratingDeviation: 77,
			popularity: 95,
			plays: 10446,
			themes: 'crushing long',
			openingTags: 'Italian_Game'
		});
	});

	it('tidak bergantung pada urutan kolom dan membuang BOM di header', () => {
		const parse = createRowParser(
			'﻿OpeningTags,NbPlays,Popularity,RatingDeviation,Rating,Themes,Moves,FEN,PuzzleId'
		);

		expect(parse('Tag,5,4,3,2,tema,m1 m2,fen,id1')).toMatchObject({
			id: 'id1',
			fen: 'fen',
			moves: 'm1 m2',
			rating: 2,
			ratingDeviation: 3,
			popularity: 4,
			plays: 5,
			themes: 'tema',
			openingTags: 'Tag'
		});
	});

	it('menolak header tanpa kolom yang dibutuhkan', () => {
		expect(() => createRowParser('PuzzleId,FEN')).toThrow('header tidak punya kolom "Moves"');
	});

	it('menandai baris rusak sebagai RowError dengan id-nya', () => {
		const parse = createRowParser(HEADER);

		expect(() => parse('x1,fen,m,abc,1,1,1,t,u,o,')).toThrow(RowError);
		expect(() => parse('x1,fen,m,abc,1,1,1,t,u,o,')).toThrow('kolom Rating');
		expect(() => parse('x2,fen,m')).toThrow('3 kolom, seharusnya 11');
		try {
			parse('x1,fen,m,abc,1,1,1,t,u,o,');
		} catch (error) {
			expect((error as RowError).id).toBe('x1');
		}
	});

	it('menggagalkan pembacaan bila ada tanda kutip, bukan membacanya keliru', () => {
		const parse = createRowParser(HEADER);

		expect(() => parse('x1,"fen,x",m,1,1,1,1,t,u,o,')).toThrow('berkutip');
	});
});

describe('keep', () => {
	const filter: KeepFilter = {
		rating: { min: 1500, max: 2100 },
		maxRatingDeviation: 80,
		minPopularity: 85,
		minPlays: 1000
	};

	it('menerima nilai tepat di batas', () => {
		expect(
			keep(filter, row({ rating: 1500, ratingDeviation: 80, popularity: 85, plays: 1000 }))
		).toBe(true);
		expect(keep(filter, row({ rating: 2100 }))).toBe(true);
	});

	it.each([
		{ rating: 1499 },
		{ rating: 2101 },
		{ ratingDeviation: 81 },
		{ popularity: 84 },
		{ plays: 999 }
	])('menolak %j', (over) => {
		expect(keep(filter, row(over))).toBe(false);
	});
});

describe('phaseOf, colourOf, slugify', () => {
	it('mengambil fase dari tema', () => {
		expect(phaseOf('crushing fork endgame short')).toBe('endgame');
		expect(phaseOf('opening short')).toBe('opening');
		expect(phaseOf('fork short')).toBe('');
		// Tema harus sama utuh, bukan sebagian.
		expect(phaseOf('openingGambit')).toBe('');
	});

	it('menentukan warna pemain sebagai sisi yang tidak jalan di FEN', () => {
		expect(colourOf('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(BLACK);
		expect(colourOf('8/8/8/8/8/8/8/8 b - - 0 1')).toBe(WHITE);
		expect(colourOf('8/8/8/8/8/8/8/8')).toBeNull();
	});

	it('membuat slug dan memecah teks di spasi', () => {
		expect(slugify("Queen's Gambit_Declined")).toBe('queen-s-gambit-declined');
		expect(fields('  a  b\tc ')).toEqual(['a', 'b', 'c']);
		expect(compare('a', 'b')).toBe(-1);
	});
});

describe('better', () => {
	it('mengurutkan paling populer, lalu paling banyak dimainkan, lalu id terkecil', () => {
		const rows = [
			row({ id: 'd', popularity: 90, plays: 5000 }),
			row({ id: 'c', popularity: 95, plays: 100 }),
			row({ id: 'b', popularity: 95, plays: 900 }),
			row({ id: 'a', popularity: 95, plays: 900 })
		];

		expect(rows.sort(better).map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
	});
});
