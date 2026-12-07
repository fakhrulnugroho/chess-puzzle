import { describe, expect, it } from 'vitest';
import type { Puzzle } from '#lib/api/puzzle.ts';
import { InvalidPuzzleError, PuzzleSession, parseUci, toUci } from './puzzle';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function puzzle(fen: string, moves: string[], extra: Partial<Puzzle> = {}): Puzzle {
	return { id: 'test:000000000000', fen, moves, ...extra };
}

/** Mainkan deret UCI sebagai user, balasan lawan dijalankan otomatis. */
function solve(session: PuzzleSession, ucis: string[]): ('correct' | 'wrong')[] {
	return ucis.map((uci) => {
		const result = session.play(parseUci(uci)!);
		if (session.state === 'opponent') session.playReply();
		return result;
	});
}

describe('parseUci / toUci', () => {
	it('mengurai langkah biasa, promosi, dan rokade', () => {
		expect(parseUci('e2e4')).toEqual({ from: 'e2', to: 'e4', promotion: undefined });
		expect(parseUci('e7e8Q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
		expect(toUci({ from: 'e1', to: 'g1' })).toBe('e1g1');
	});

	it('menolak teks yang bukan UCI', () => {
		expect(parseUci('Nf3')).toBeNull();
		expect(parseUci('e2e9')).toBeNull();
	});
});

describe('PuzzleSession', () => {
	// Contoh dari api/docs/puzzle-api.md: hitam yang melangkah, dengan dua alternatif.
	const DOC_PUZZLE = puzzle(
		'3r1r1k/ppp3pB/2n2qQ1/8/5P1b/2P2N1b/PP1B3P/R5KR b - - 0 1',
		['d8d2', 'f3d2', 'c6d4', 'g6h5', 'f6g5'],
		{
			alternatives: [
				{ ply: 2, moves: ['f6f4'] },
				{ ply: 4, moves: ['d4e2', 'h5e2', 'f6b6'] }
			]
		}
	);

	it('memakai sisi yang mendapat giliran sebagai sisi pemain', () => {
		const session = new PuzzleSession(DOC_PUZZLE);
		expect(session.playerColor).toBe('black');
		expect(session.state).toBe('player');
		expect(session.progress).toEqual({ done: 0, total: 3 });
	});

	it('menyelesaikan main line dengan balasan lawan otomatis', () => {
		const session = new PuzzleSession(DOC_PUZZLE);
		expect(session.play(parseUci('d8d2')!)).toBe('correct');
		expect(session.state).toBe('opponent');
		session.playReply();
		expect(session.state).toBe('player');
		expect(session.progress).toEqual({ done: 1, total: 3 });
		expect(solve(session, ['c6d4', 'f6g5'])).toEqual(['correct', 'correct']);
		expect(session.state).toBe('solved');
	});

	it('langkah salah tidak mengubah posisi dan boleh dicoba lagi', () => {
		const session = new PuzzleSession(DOC_PUZZLE);
		const before = session.chess.fen();
		expect(session.play(parseUci('a7a6')!)).toBe('wrong');
		expect(session.chess.fen()).toBe(before);
		expect(session.state).toBe('player');
		expect(session.play(parseUci('d8d2')!)).toBe('correct');
	});

	it('menolak langkah ilegal tanpa melempar error', () => {
		const session = new PuzzleSession(DOC_PUZZLE);
		expect(session.play({ from: 'a7', to: 'a3' })).toBe('wrong');
	});

	it('menerima alternatif satu langkah dan langsung selesai', () => {
		const session = new PuzzleSession(DOC_PUZZLE);
		expect(solve(session, ['d8d2', 'f6f4'])).toEqual(['correct', 'correct']);
		expect(session.state).toBe('solved');
	});

	it('mengikuti lanjutan alternatif, bukan main line', () => {
		const session = new PuzzleSession(DOC_PUZZLE);
		expect(solve(session, ['d8d2', 'c6d4', 'd4e2'])).toEqual(['correct', 'correct', 'correct']);
		// Balasan lawan diambil dari jalur alternatif (h5e2).
		expect(session.chess.history().at(-1)).toBe('Qxe2');
		expect(solve(session, ['f6b6'])).toEqual(['correct']);
		expect(session.state).toBe('solved');
	});

	it('mengabaikan alternatif di ply ganjil', () => {
		const session = new PuzzleSession(
			puzzle(START, ['e2e4', 'e7e5', 'g1f3'], { alternatives: [{ ply: 1, moves: ['c7c5'] }] })
		);
		solve(session, ['e2e4']);
		expect(session.chess.history()).toEqual(['e4', 'e5']);
	});

	it('tidak memakai alternatif main line sesudah menyimpang ke jalur lain', () => {
		const session = new PuzzleSession(
			puzzle(START, ['e2e4', 'e7e5', 'g1f3'], {
				alternatives: [
					{ ply: 0, moves: ['d2d4', 'd7d5', 'c2c4'] },
					{ ply: 2, moves: ['b1c3'] }
				]
			})
		);
		expect(solve(session, ['d2d4', 'b1c3', 'c2c4'])).toEqual(['correct', 'wrong', 'correct']);
		expect(session.state).toBe('solved');
	});

	describe('langkah terakhir pemain', () => {
		const MATE_IN_ONE = '7k/6pp/8/8/8/8/8/RR4K1 w - - 0 1';

		it('menerima skakmat lain yang tidak ada di data', () => {
			const session = new PuzzleSession(puzzle(MATE_IN_ONE, ['a1a8']));
			expect(session.play(parseUci('b1b8')!)).toBe('correct');
			expect(session.state).toBe('solved');
		});

		it('menolak langkah lain yang bukan skakmat', () => {
			const session = new PuzzleSession(puzzle(MATE_IN_ONE, ['a1a8']));
			expect(session.play(parseUci('a1a7')!)).toBe('wrong');
		});

		it('tidak menerima skakmat lain sebelum langkah terakhir', () => {
			// Data masih berlanjut, jadi mat yang berbeda dari data dinilai salah.
			const session = new PuzzleSession(puzzle(MATE_IN_ONE, ['a1a7', 'g7g6', 'a7a8']));
			expect(session.play(parseUci('b1b8')!)).toBe('wrong');
		});

		it('memutar balasan terakhir lalu selesai bila jumlah langkah genap', () => {
			const session = new PuzzleSession(puzzle(START, ['e2e4', 'e7e5']));
			expect(session.play(parseUci('e2e4')!)).toBe('correct');
			expect(session.state).toBe('opponent');
			session.playReply();
			expect(session.state).toBe('solved');
			expect(session.progress).toEqual({ done: 1, total: 1 });
		});
	});

	it('membandingkan promosi dalam UCI', () => {
		const session = new PuzzleSession(puzzle('8/P7/8/8/8/8/8/k6K w - - 0 1', ['a7a8q']));
		expect(session.play({ from: 'a7', to: 'a8', promotion: 'r' })).toBe('wrong');
		expect(session.play({ from: 'a7', to: 'a8', promotion: 'q' })).toBe('correct');
	});

	it('mengenali rokade yang ditulis sebagai langkah raja', () => {
		const session = new PuzzleSession(puzzle('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', ['e1g1']));
		expect(session.play({ from: 'e1', to: 'g1' })).toBe('correct');
	});

	it('reset kembali ke posisi awal dan main line', () => {
		const session = new PuzzleSession(DOC_PUZZLE);
		solve(session, ['d8d2', 'f6f4']);
		session.reset();
		expect(session.chess.fen()).toBe(DOC_PUZZLE.fen);
		expect(session.state).toBe('player');
		expect(solve(session, ['d8d2', 'c6d4', 'f6g5'])).toEqual(['correct', 'correct', 'correct']);
	});

	it('menolak data yang tidak bisa dimainkan', () => {
		expect(() => new PuzzleSession(puzzle('bukan fen', ['e2e4']))).toThrow(InvalidPuzzleError);
		expect(() => new PuzzleSession(puzzle(START, []))).toThrow(InvalidPuzzleError);
		expect(() => new PuzzleSession(puzzle(START, ['e2e5']))).toThrow(InvalidPuzzleError);
	});
});
