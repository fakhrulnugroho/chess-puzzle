import { describe, expect, it } from 'vitest';
import { ConvertError, convertLichessPuzzle } from './convert.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('convertLichessPuzzle', () => {
	it('memainkan langkah lawan lebih dulu, memberi id berprefiks, dan meneruskan rating', () => {
		const puzzle = convertLichessPuzzle('0008x', START, ['e2e4', 'e7e5', 'g1f3'], 2, 1650);

		expect(puzzle).toEqual({
			id: 'lichess:0008x',
			// Dorongan dua langkah menulis kotak en passant, walau tidak ada pion yang bisa menangkap.
			fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
			moves: ['e7e5', 'g1f3'],
			difficulty: 2,
			rating: 1650
		});
	});

	it('menulis kotak en passant hitam di baris 6', () => {
		const puzzle = convertLichessPuzzle(
			'a',
			'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
			['d7d5', 'e4d5'],
			1,
			1500
		);

		expect(puzzle.fen).toBe('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
	});

	it('tidak menulis kotak en passant bila langkah lawan bukan dorongan dua langkah', () => {
		const puzzle = convertLichessPuzzle('a', START, ['e2e3', 'e7e5'], 1, 1500);

		expect(puzzle.fen).toBe('rnbqkbnr/pppppppp/8/8/8/4P3/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
	});

	it('mempertahankan kotak en passant yang tangkapannya legal', () => {
		const puzzle = convertLichessPuzzle(
			'a',
			'4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1',
			['e2e4', 'd4e3'],
			1,
			1500
		);

		expect(puzzle.fen).toBe('4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1');
		expect(puzzle.moves).toEqual(['d4e3']);
	});

	it('mengubah rokade dan promosi ke notasi UCI', () => {
		const castling = convertLichessPuzzle(
			'a',
			'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
			['e1g1', 'e8c8'],
			1,
			1500
		);
		expect(castling.fen).toBe('r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1');
		expect(castling.moves).toEqual(['e8c8']);

		const promotion = convertLichessPuzzle(
			'a',
			'4k3/8/8/8/8/8/p7/4K3 w - - 0 1',
			['e1d1', 'a2a1q'],
			1,
			1500
		);
		expect(promotion.fen).toBe('4k3/8/8/8/8/8/p7/3K4 b - - 1 1');
		expect(promotion.moves).toEqual(['a2a1q']);
	});

	it('melengkapi FEN 4 field dan nomor langkah 0', () => {
		const four = convertLichessPuzzle(
			'a',
			'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',
			['e2e4', 'e7e5'],
			1,
			1500
		);
		const zero = convertLichessPuzzle(
			'a',
			'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 0',
			['e2e4', 'e7e5'],
			1,
			1500
		);

		expect(four.fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
		expect(zero.fen).toBe(four.fen);
	});

	it.each([
		['id kosong', '', START, ['e2e4', 'e7e5'], 'PuzzleId kosong'],
		['solusi terlalu pendek', 'a', START, ['e2e4'], 'sedikitnya satu langkah pemain'],
		['langkah lawan ilegal', 'a', START, ['e2e5', 'e7e5'], 'tidak legal'],
		['langkah pemain ilegal', 'a', START, ['e2e4', 'e7e3'], 'tidak legal'],
		['bukan notasi UCI', 'a', START, ['e2e4', 'Nf6'], 'bukan notasi UCI'],
		['FEN rusak', 'a', 'bukan fen sama sekali ini', ['e2e4', 'e7e5'], 'FEN'],
		[
			'FEN kekurangan field',
			'a',
			'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w',
			['e2e4', 'e7e5'],
			'FEN'
		]
	])('menolak %s', (_name, id, fen, moves, message) => {
		expect(() => convertLichessPuzzle(id, fen, moves, 1, 1500)).toThrow(ConvertError);
		expect(() => convertLichessPuzzle(id, fen, moves, 1, 1500)).toThrow(message);
	});
});
