import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { LOW_TIME_MS } from './chess/clock';
import { crossedLowTime, endSound, moveSound, parseSoundEnabled } from './sound';

/** Mainkan `san` dari posisi `fen` dan kembalikan objek langkahnya. */
function play(fen: string, san: string) {
	return new Chess(fen).move(san);
}

describe('moveSound', () => {
	it('langkah biasa', () => {
		expect(moveSound(new Chess().move('e4'))).toBe('move');
	});

	it('makan bidak', () => {
		const chess = new Chess();
		chess.move('e4');
		chess.move('d5');
		expect(moveSound(chess.move('exd5'))).toBe('capture');
	});

	it('en passant terhitung makan', () => {
		const fen = 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3';
		expect(moveSound(play(fen, 'exf6'))).toBe('capture');
	});

	it('rokade pendek dan panjang memakai suara langkah biasa', () => {
		const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
		expect(moveSound(play(fen, 'O-O'))).toBe('move');
		expect(moveSound(play(fen, 'O-O-O'))).toBe('move');
	});

	it('promosi, juga promosi sambil makan', () => {
		expect(moveSound(play('8/4P3/8/8/8/8/k7/7K w - - 0 1', 'e8=N'))).toBe('promote');
		expect(moveSound(play('3r4/4P3/8/8/8/8/k7/7K w - - 0 1', 'exd8=N'))).toBe('promote');
	});

	it('skak mengalahkan makan dan promosi', () => {
		expect(moveSound(play('4k3/8/8/8/8/8/8/4K2R w - - 0 1', 'Rh8+'))).toBe('check');
		expect(moveSound(play('4k3/8/8/4r3/8/8/8/4R1K1 w - - 0 1', 'Rxe5+'))).toBe('check');
		expect(moveSound(play('k7/4P3/8/8/8/8/8/7K w - - 0 1', 'e8=Q+'))).toBe('check');
	});

	it('skakmat ditandai skak; pemanggil yang menggantinya dengan suara akhir', () => {
		const chess = new Chess();
		for (const san of ['f3', 'e5', 'g4']) chess.move(san);
		expect(moveSound(chess.move('Qh4#'))).toBe('check');
	});
});

describe('endSound', () => {
	it('menang, kalah, atau remis dilihat dari sisi pemain', () => {
		expect(endSound('white', 'white')).toBe('win');
		expect(endSound('black', 'white')).toBe('loss');
		expect(endSound(null, 'black')).toBe('draw');
	});
});

describe('crossedLowTime', () => {
	it('hanya benar saat sisa waktu turun melewati ambang', () => {
		expect(crossedLowTime(LOW_TIME_MS + 50, LOW_TIME_MS - 50)).toBe(true);
		expect(crossedLowTime(LOW_TIME_MS, LOW_TIME_MS - 1)).toBe(true);
	});

	it('tidak berulang selama sudah di bawah ambang, dan tidak di atasnya', () => {
		expect(crossedLowTime(LOW_TIME_MS - 100, LOW_TIME_MS - 200)).toBe(false);
		expect(crossedLowTime(LOW_TIME_MS + 200, LOW_TIME_MS)).toBe(false);
	});
});

describe('parseSoundEnabled', () => {
	it('aktif secara default dan mati hanya bila disimpan "0"', () => {
		expect(parseSoundEnabled(null)).toBe(true);
		expect(parseSoundEnabled('1')).toBe(true);
		expect(parseSoundEnabled('0')).toBe(false);
	});
});
