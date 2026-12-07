import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
	gameStatus,
	isGameOver,
	isPromotion,
	lastMove,
	lastPlayedMove,
	statusText,
	toDests,
	toSquare
} from './rules';

describe('toDests', () => {
	it('memetakan 20 langkah pembuka dari 10 petak asal', () => {
		const dests = toDests(new Chess());
		const total = [...dests.values()].reduce((sum, targets) => sum + targets.length, 0);
		expect(dests.size).toBe(10);
		expect(total).toBe(20);
		expect(dests.get('g1')).toEqual(expect.arrayContaining(['f3', 'h3']));
	});

	it('menyertakan rokade ke dua arah', () => {
		const dests = toDests(new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'));
		expect(dests.get('e1')).toEqual(expect.arrayContaining(['g1', 'c1']));
	});

	it('menyertakan en passant', () => {
		const dests = toDests(new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2'));
		expect(dests.get('e5')).toContain('d6');
	});
});

describe('isPromotion', () => {
	const chess = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');

	it('mengenali pion yang mencapai baris terakhir', () => {
		expect(isPromotion(chess, 'a7', 'a8')).toBe(true);
	});

	it('tidak menganggap langkah bidak lain sebagai promosi', () => {
		expect(isPromotion(chess, 'h1', 'g1')).toBe(false);
	});

	it('tidak menganggap langkah pion biasa sebagai promosi', () => {
		expect(isPromotion(new Chess(), 'e2', 'e4')).toBe(false);
	});
});

describe('toSquare', () => {
	it('menerima petak papan dan menolak key di luar papan', () => {
		expect(toSquare('e4')).toBe('e4');
		expect(toSquare('a0')).toBeNull();
	});
});

describe('lastMove', () => {
	it('kosong di awal partai lalu mengikuti langkah dan undo', () => {
		const chess = new Chess();
		expect(lastMove(chess)).toBeUndefined();
		chess.move('e4');
		chess.move('e5');
		expect(lastMove(chess)).toEqual(['e7', 'e5']);
		chess.undo();
		expect(lastMove(chess)).toEqual(['e2', 'e4']);
	});
});

describe('lastPlayedMove', () => {
	it('kosong sebelum ada langkah, lalu berisi langkah terakhir', () => {
		const chess = new Chess();
		expect(lastPlayedMove(chess)).toBeUndefined();
		chess.move('e4');
		chess.move('d5');
		chess.move('exd5');
		const move = lastPlayedMove(chess);
		expect(move?.san).toBe('exd5');
		expect(move?.isCapture()).toBe(true);
	});
});

describe('gameStatus', () => {
	it('giliran putih di posisi awal', () => {
		const status = gameStatus(new Chess());
		expect(status).toEqual({ kind: 'playing', turn: 'white', check: false });
		expect(isGameOver(status)).toBe(false);
		expect(statusText(status)).toBe('Giliran putih');
	});

	it('mendeteksi skak', () => {
		const chess = new Chess('rnbqkbnr/ppp2ppp/3p4/1B2p3/4P3/8/PPPP1PPP/RNBQK1NR b KQkq - 1 3');
		const status = gameStatus(chess);
		expect(status).toEqual({ kind: 'playing', turn: 'black', check: true });
		expect(statusText(status)).toBe('Skak! Giliran hitam');
	});

	it("mendeteksi skakmat (fool's mate)", () => {
		const chess = new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
		const status = gameStatus(chess);
		expect(status).toEqual({ kind: 'checkmate', winner: 'black' });
		expect(isGameOver(status)).toBe(true);
		expect(statusText(status)).toBe('Skakmat, hitam menang');
	});

	it('mendeteksi stalemate', () => {
		const status = gameStatus(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'));
		expect(status).toEqual({ kind: 'stalemate' });
		expect(statusText(status)).toBe('Remis: stalemate');
	});

	it('mendeteksi remis karena material tidak cukup', () => {
		const status = gameStatus(new Chess('8/8/8/4k3/8/8/8/4K3 w - - 0 1'));
		expect(status).toEqual({ kind: 'draw', reason: 'insufficient' });
	});

	it('mendeteksi remis karena posisi berulang tiga kali', () => {
		const chess = new Chess();
		for (let i = 0; i < 2; i++) {
			for (const san of ['Nf3', 'Nf6', 'Ng1', 'Ng8']) chess.move(san);
		}
		expect(gameStatus(chess)).toEqual({ kind: 'draw', reason: 'threefold' });
	});

	it('mendeteksi remis aturan 50 langkah', () => {
		const status = gameStatus(new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 100 80'));
		expect(status).toEqual({ kind: 'draw', reason: 'fifty-moves' });
	});
});
