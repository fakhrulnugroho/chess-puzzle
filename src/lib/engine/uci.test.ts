import { describe, expect, it } from 'vitest';
import { parseBestMove, parseScore, whiteEval } from './uci.ts';

describe('parseScore', () => {
	it('membaca cp dan mate', () => {
		expect(parseScore('info depth 12 seldepth 15 score cp 34 nodes 100 pv e2e4 e7e5')).toEqual({
			score: { cp: 34 },
			bound: false
		});
		expect(parseScore('info depth 9 score mate -3 pv a1a2')).toEqual({
			score: { mate: -3 },
			bound: false
		});
		expect(parseScore('info depth 0 score mate 0')).toEqual({ score: { mate: 0 }, bound: false });
	});

	it('menandai skor batas tetapi tetap membacanya', () => {
		expect(parseScore('info depth 8 score cp 12 upperbound nodes 1 pv e2e4')).toEqual({
			score: { cp: 12 },
			bound: true
		});
		expect(parseScore('info depth 8 score cp 12 lowerbound')?.bound).toBe(true);
	});

	it('mengubah -0 menjadi 0', () => {
		expect(parseScore('info depth 1 score cp -0')?.score).toEqual({ cp: 0 });
	});

	it('mengabaikan baris tanpa skor', () => {
		expect(parseScore('info depth 5 currmove e2e4 currmovenumber 1')).toBeNull();
		expect(parseScore('info string NNUE evaluation using nn-xyz score cp 10')).toBeNull();
		expect(parseScore('bestmove e2e4')).toBeNull();
		expect(parseScore('info score cp abc')).toBeNull();
		expect(parseScore('info score wdl 1 2 3')).toBeNull();
	});
});

describe('parseBestMove', () => {
	it('langkah, kosong untuk (none), dan null untuk baris lain', () => {
		expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
		expect(parseBestMove('bestmove (none)')).toBe('');
		expect(parseBestMove('bestmove')).toBe('');
		expect(parseBestMove('info depth 1')).toBeNull();
	});
});

describe('whiteEval', () => {
	it('membalik tanda sesudah ply ganjil', () => {
		expect(whiteEval({ cp: 30 }, 0)).toEqual({ cp: 30 });
		expect(whiteEval({ cp: 30 }, 1)).toEqual({ cp: -30 });
		expect(whiteEval({ mate: 2 }, 3)).toEqual({ mate: -2 });
		expect(whiteEval({ mate: 2 }, 2)).toEqual({ mate: 2 });
	});

	it('tanpa -0', () => {
		expect(whiteEval({ cp: 0 }, 1)).toEqual({ cp: 0 });
		expect(Object.is(whiteEval({ mate: 0 }, 1).mate, 0)).toBe(true);
	});
});
