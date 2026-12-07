import { describe, expect, it } from 'vitest';
import {
	BOARD_TOKENS,
	MOVE_COUNT,
	boardTokens,
	encodePosition,
	indexToUci,
	mirrorFen,
	mirrorUci,
	moveIndex
} from './encode.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

/** Kanal bidak di token, urutan P N B R Q K p n b r q k. */
const channel = (piece: string) => 'PNBRQKpnbrqk'.indexOf(piece);
const token = (tokens: Float32Array, square: number, piece: string) =>
	tokens[square * 12 + channel(piece)];

describe('vocab langkah', () => {
	it('cocok dengan indeks all_moves_maia3.json upstream', () => {
		expect(moveIndex('a1a1')).toBe(0);
		expect(moveIndex('a1b1')).toBe(1);
		expect(moveIndex('b1a1')).toBe(64);
		expect(moveIndex('e2e4')).toBe(796);
		expect(moveIndex('h8h8')).toBe(4095);
		expect(moveIndex('a7a8q')).toBe(4096);
		expect(moveIndex('h7f8q')).toBe(4340);
		expect(moveIndex('h7h8n')).toBe(4351);
	});

	it('bolak-balik konsisten dan unik untuk seluruh 4352 entri', () => {
		const seen = new Set<string>();
		for (let i = 0; i < MOVE_COUNT; i++) {
			const uci = indexToUci(i);
			expect(moveIndex(uci)).toBe(i);
			seen.add(uci);
		}
		expect(seen.size).toBe(MOVE_COUNT);
	});

	it('menolak langkah di luar vocab', () => {
		expect(moveIndex('e2e4q')).toBeUndefined();
		expect(moveIndex('e7e8k')).toBeUndefined();
		expect(moveIndex('e9e8')).toBeUndefined();
		expect(() => indexToUci(MOVE_COUNT)).toThrow(RangeError);
	});
});

describe('mirrorFen', () => {
	it('membalik baris, menukar warna, giliran, dan hak rokade', () => {
		expect(mirrorFen('r3k2r/8/8/8/8/8/8/R3K2R w Kq - 3 20')).toBe(
			'r3k2r/8/8/8/8/8/8/R3K2R b Qk - 3 20'
		);
		expect(mirrorFen(START)).toBe(START.replace(' w ', ' b '));
	});

	it('mencerminkan petak en passant', () => {
		expect(mirrorFen('4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1')).toBe(
			'4k3/8/8/3Pp3/8/8/8/4K3 w - e6 0 1'
		);
	});

	it('kembali ke FEN asal bila dicerminkan dua kali', () => {
		const fen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
		expect(mirrorFen(mirrorFen(fen))).toBe(fen);
	});

	it('mencerminkan langkah UCI termasuk promosi', () => {
		expect(mirrorUci('e2e4')).toBe('e7e5');
		expect(mirrorUci('a7a8q')).toBe('a2a1q');
	});
});

describe('boardTokens', () => {
	it('memakai a1 sebagai petak 0 dan h8 sebagai petak 63', () => {
		const tokens = boardTokens(START);
		expect(tokens).toHaveLength(BOARD_TOKENS);
		expect(token(tokens, 0, 'R')).toBe(1);
		expect(token(tokens, 4, 'K')).toBe(1);
		expect(token(tokens, 12, 'P')).toBe(1);
		expect(token(tokens, 60, 'k')).toBe(1);
		expect(token(tokens, 63, 'r')).toBe(1);
		expect(tokens.reduce((sum, value) => sum + value, 0)).toBe(32);
	});
});

describe('encodePosition', () => {
	it('tidak mencerminkan posisi giliran putih', () => {
		const encoded = encodePosition(START);
		expect(encoded.mirrored).toBe(false);
		expect(encoded.legal).toHaveLength(20);
		expect(encoded.legal).toContain(moveIndex('e2e4'));
	});

	it('mencerminkan posisi giliran hitam sehingga model melihat dari sisi putih', () => {
		const encoded = encodePosition(AFTER_E4);
		expect(encoded.mirrored).toBe(true);
		expect(encoded.legal).toHaveLength(20);
		// e7e5 milik hitam menjadi e2e4 setelah dicerminkan.
		expect(encoded.legal).toContain(796);
		// Pion putih e4 menjadi pion hitam di e5 (petak 36).
		expect(token(encoded.tokens, 36, 'p')).toBe(1);
		// Raja hitam e8 menjadi raja putih di e1.
		expect(token(encoded.tokens, 4, 'K')).toBe(1);
	});

	it('memasukkan en passant dan promosi ke daftar langkah legal', () => {
		const enPassant = encodePosition('4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1');
		expect(enPassant.legal).toContain(moveIndex('d5e6'));

		const promotion = encodePosition('8/8/8/8/8/8/p7/4K2k b - - 0 1');
		expect(promotion.mirrored).toBe(true);
		expect(promotion.legal).toEqual(expect.arrayContaining([4096, 4097, 4098, 4099]));
	});
});
