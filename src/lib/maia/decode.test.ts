import { describe, expect, it } from 'vitest';
import { decodePolicy, decodeValue } from './decode.ts';
import { MOVE_COUNT, encodePosition, moveIndex } from './encode.ts';

/** Logits nol semua kecuali indeks tertentu, untuk mengarahkan langkah teratas. */
function logitsWith(boosts: Record<number, number>): Float32Array {
	const logits = new Float32Array(MOVE_COUNT);
	for (const [index, value] of Object.entries(boosts)) logits[Number(index)] = value;
	return logits;
}

describe('decodePolicy', () => {
	it('menghitung softmax hanya atas langkah legal dan mengurutkannya', () => {
		const { legal, mirrored } = encodePosition(
			'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
		);
		// Langkah ilegal dengan logit sangat besar tidak boleh ikut.
		const logits = logitsWith({ [moveIndex('e2e4')!]: 3, [moveIndex('e1e8')!]: 50 });
		const moves = decodePolicy(logits, legal, mirrored);

		expect(moves).toHaveLength(20);
		expect(moves[0].uci).toBe('e2e4');
		expect(moves.some((move) => move.uci === 'e1e8')).toBe(false);
		expect(moves.reduce((sum, move) => sum + move.probability, 0)).toBeCloseTo(1, 6);
		expect(moves[0].probability).toBeGreaterThan(moves[1].probability);
	});

	it('mencerminkan balik langkah hitam ke koordinat papan asli', () => {
		const { legal, mirrored } = encodePosition(
			'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
		);
		const moves = decodePolicy(logitsWith({ 796: 5 }), legal, mirrored);
		expect(moves[0].uci).toBe('e7e5');
	});

	it('mencerminkan balik promosi hitam', () => {
		const { legal, mirrored } = encodePosition('8/8/8/8/8/8/p7/4K2k b - - 0 1');
		const moves = decodePolicy(logitsWith({ [moveIndex('a7a8n')!]: 5 }), legal, mirrored);
		expect(moves[0].uci).toBe('a2a1n');
	});

	it('mengembalikan daftar kosong bila tidak ada langkah legal', () => {
		expect(decodePolicy(new Float32Array(MOVE_COUNT), [], false)).toEqual([]);
	});
});

describe('decodeValue', () => {
	it('membagi rata peluang bila logit sama', () => {
		const value = decodeValue([0, 0, 0], false);
		expect(value.win).toBeCloseTo(1 / 3, 6);
		expect(value.whiteScore).toBeCloseTo(0.5, 6);
	});

	it('menyatakan skor dari sudut pandang putih', () => {
		// Urutan logit: kalah, remis, menang bagi pihak yang giliran.
		expect(decodeValue([0, -50, 50], false).whiteScore).toBeCloseTo(1, 6);
		expect(decodeValue([0, -50, 50], true).whiteScore).toBeCloseTo(0, 6);
		expect(decodeValue([0, -50, 50], true).win).toBeCloseTo(1, 6);
	});
});
