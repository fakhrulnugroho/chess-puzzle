import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { TIME_CONTROLS } from './clock.ts';
import { buildPgn, formatClk, pgnResult, pgnTimeControl, type PgnInput } from './pgn.ts';

/** 3+2. */
const BLITZ = TIME_CONTROLS[0];
const FOOLS_MATE = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];

function input(overrides: Partial<PgnInput> = {}): PgnInput {
	return {
		event: 'Skaq+ Lawan Maia',
		playerColor: 'white',
		playerElo: null,
		maiaElo: 1500,
		timeControl: null,
		result: 'loss',
		termination: 'checkmate',
		moves: FOOLS_MATE,
		moveTimesMs: [0, 0, 0, 0],
		startedAt: '2026-12-08T13:05:09.000Z',
		...overrides
	};
}

describe('pgnResult', () => {
	it.each([
		['win', 'white', '1-0'],
		['win', 'black', '0-1'],
		['loss', 'white', '0-1'],
		['loss', 'black', '1-0'],
		['draw', 'white', '1/2-1/2']
	] as const)('%s sebagai %s → %s', (result, color, expected) => {
		expect(pgnResult(result, color)).toBe(expected);
	});

	it('partai belum berakhir → *', () => {
		expect(pgnResult(null, 'white')).toBe('*');
	});
});

describe('pgnTimeControl', () => {
	it('detik+detik, atau - tanpa batas waktu', () => {
		expect(pgnTimeControl(BLITZ)).toBe('180+2');
		expect(pgnTimeControl(null)).toBe('-');
	});
});

describe('formatClk', () => {
	it('h:mm:ss dibulatkan ke atas', () => {
		expect(formatClk(180_000)).toBe('0:03:00');
		expect(formatClk(59_001)).toBe('0:01:00');
		expect(formatClk(3_725_000)).toBe('1:02:05');
		expect(formatClk(-5)).toBe('0:00:00');
	});
});

describe('buildPgn', () => {
	it('menulis tag dan langkah SAN', () => {
		const pgn = buildPgn(input());

		expect(pgn).toContain('[Event "Skaq+ Lawan Maia"]');
		expect(pgn).toContain('[Site "Skaq+"]');
		expect(pgn).toContain('[Date "2026.12.08"]');
		expect(pgn).toContain('[Round "-"]');
		expect(pgn).toContain('[White "Pemain"]');
		expect(pgn).toContain('[Black "Maia 1500"]');
		expect(pgn).toContain('[Result "0-1"]');
		expect(pgn).toContain('[UTCTime "13:05:09"]');
		expect(pgn).toContain('[WhiteElo "?"]');
		expect(pgn).toContain('[BlackElo "1500"]');
		expect(pgn).toContain('[TimeControl "-"]');
		expect(pgn).toContain('[Termination "Normal"]');
		expect(pgn?.endsWith('1. f3 e5 2. g4 Qh4# 0-1')).toBe(true);
	});

	it('pemain hitam dengan rating di tag Black', () => {
		const pgn = buildPgn(
			input({ playerColor: 'black', playerElo: 800, result: 'win', round: '3' })
		);
		expect(pgn).toContain('[White "Maia 1500"]');
		expect(pgn).toContain('[Black "Pemain"]');
		expect(pgn).toContain('[WhiteElo "1500"]');
		expect(pgn).toContain('[BlackElo "800"]');
		expect(pgn).toContain('[Round "3"]');
		expect(pgn).toContain('[Result "0-1"]');
	});

	it('bisa dibaca ulang chess.js dengan posisi yang sama', () => {
		const pgn = buildPgn(input({ timeControl: BLITZ, moveTimesMs: [1_000, 2_000, 3_000, 4_000] }));
		const chess = new Chess();
		chess.loadPgn(pgn ?? '');
		expect(chess.history()).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
		expect(chess.getHeaders().Result).toBe('0-1');
	});

	it('menulis jam tiap langkah untuk partai berjam, langkah pertama putih tanpa potongan', () => {
		const pgn = buildPgn(input({ timeControl: BLITZ, moveTimesMs: [5_000, 2_000, 3_000, 4_000] }));
		expect(pgn).toContain('[TimeControl "180+2"]');
		// Putih: 180 → 180 (langkah pertama) → 180 − 3 + 2; hitam: 180 − 2 + 2 → 180 − 4 + 2.
		expect(pgn).toContain(
			'1. f3 {[%clk 0:03:00]} e5 {[%clk 0:03:00]} 2. g4 {[%clk 0:02:59]} Qh4# {[%clk 0:02:58]}'
		);
	});

	it('tanpa jam bila lama tiap ply tidak tercatat', () => {
		expect(buildPgn(input({ timeControl: BLITZ }))).not.toContain('%clk');
	});

	it('menulis promosi sebagai SAN', () => {
		const chess = new Chess();
		const moves = ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'b8c6', 'b7a8q'];
		const pgn = buildPgn(
			input({ moves, moveTimesMs: moves.map(() => 0), result: null, termination: null })
		);
		expect(pgn).toContain('bxa8=Q');
		expect(pgn).toContain('[Result "*"]');
		expect(pgn).toContain('[Termination "Unterminated"]');
		expect(chess.loadPgn(pgn ?? '')).toBeUndefined();
	});

	it('game tanpa langkah: baris kosong sebelum hasil', () => {
		const pgn = buildPgn(input({ moves: [], moveTimesMs: [], termination: 'abandoned' }));
		expect(pgn).toContain('[Termination "Abandoned"]');
		expect(pgn?.endsWith(']\n\n0-1')).toBe(true);
	});

	it('waktu habis ditulis sebagai Time forfeit', () => {
		const pgn = buildPgn(input({ result: 'win', termination: 'timeout', moves: ['e2e4'] }));
		expect(pgn).toContain('[Termination "Time forfeit"]');
	});

	it('langkah ilegal → null', () => {
		expect(buildPgn(input({ moves: ['e2e5'], moveTimesMs: [0] }))).toBeNull();
	});
});
