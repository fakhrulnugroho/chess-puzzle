import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { materialSummary } from './material';

function play(moves: string[], fen?: string): Chess {
	const chess = new Chess(fen);
	for (const move of moves) chess.move(move);
	return chess;
}

describe('materialSummary', () => {
	it('kosong dan seimbang di posisi awal', () => {
		expect(materialSummary(new Chess())).toEqual({
			captured: { white: [], black: [] },
			advantage: { white: 0, black: 0 }
		});
	});

	it('pertukaran kuda dengan gajah tetap seimbang', () => {
		// 3. Bxc6 dxc6: gajah putih memakan kuda, pion hitam memakan gajah.
		const chess = play(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6']);
		expect(materialSummary(chess)).toEqual({
			captured: { white: ['n'], black: ['b'] },
			advantage: { white: 0, black: 0 }
		});
	});

	it('pion yang dimakan tanpa balasan memberi +1 ke pemakannya', () => {
		const chess = play(['e4', 'd5', 'exd5']);
		expect(materialSummary(chess)).toEqual({
			captured: { white: ['p'], black: [] },
			advantage: { white: 1, black: 0 }
		});
	});

	it('mencatat en passant sebagai pion yang dimakan', () => {
		const chess = play(['e4', 'a6', 'e5', 'd5', 'exd6']);
		expect(materialSummary(chess).captured.white).toEqual(['p']);
	});

	it('mengurutkan bidak yang dimakan dari pion ke menteri', () => {
		const chess = play(
			['Qxd8+', 'Kxd8', 'Rxa7', 'Ke8', 'Rxa8+'],
			'r2qk3/p7/8/8/8/8/8/R2QK3 w - - 0 1'
		);
		expect(materialSummary(chess).captured.white).toEqual(['p', 'r', 'q']);
	});

	it('promosi menambah poin tanpa mencatat pion sebagai dimakan', () => {
		const chess = play(['a8=Q'], '7k/P7/8/8/8/8/8/K7 w - - 0 1');
		// Sebelum promosi hanya ada satu pion putih (+1); sesudahnya satu menteri (+9).
		expect(materialSummary(chess)).toEqual({
			captured: { white: [], black: [] },
			advantage: { white: 9, black: 0 }
		});
	});

	it('menteri hasil promosi yang dimakan tercatat sebagai menteri', () => {
		const chess = play(['b8=Q+', 'Kxb8'], '8/kP6/8/8/8/8/8/7K w - - 0 1');
		expect(materialSummary(chess)).toEqual({
			captured: { white: [], black: ['q'] },
			advantage: { white: 0, black: 0 }
		});
	});

	it('keunggulan hitam tampil di sisi hitam', () => {
		const chess = play(['e4', 'd5', 'Nc3', 'dxe4']);
		expect(materialSummary(chess).advantage).toEqual({ white: 0, black: 1 });
	});
});
