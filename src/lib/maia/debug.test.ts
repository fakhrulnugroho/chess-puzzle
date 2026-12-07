import { describe, expect, it } from 'vitest';
import { PREDICTION_ROWS, drawRows, percent, predictionRows } from './debug.ts';
import { NORMAL_SAMPLING, drawMove } from './play.ts';

const MOVES = [
	{ uci: 'e2e4', probability: 0.5 },
	{ uci: 'd2d4', probability: 0.4 },
	{ uci: 'a2a3', probability: 0.05 },
	{ uci: 'h2h4', probability: 0.05 }
];

describe('percent', () => {
	it('menampilkan satu desimal', () => {
		expect(percent(0.42)).toBe('42.0%');
		expect(percent(0.0004)).toBe('0.0%');
		expect(percent(1)).toBe('100.0%');
	});
});

describe('predictionRows', () => {
	it('mengambil langkah teratas sesuai batas', () => {
		expect(predictionRows(MOVES, 2)).toEqual([
			{ uci: 'e2e4', peluang: '50.0%' },
			{ uci: 'd2d4', peluang: '40.0%' }
		]);
	});

	it('memakai PREDICTION_ROWS sebagai batas bawaan', () => {
		const many = Array.from({ length: 20 }, (_, i) => ({ uci: `m${i}`, probability: 0.05 }));
		expect(predictionRows(many)).toHaveLength(PREDICTION_ROWS);
		expect(predictionRows(MOVES)).toHaveLength(MOVES.length);
	});
});

describe('drawRows', () => {
	it('menandai langkah terpilih di antara langkah yang ikut diundi', () => {
		const rows = drawRows(drawMove(MOVES, NORMAL_SAMPLING, () => 0.9));
		expect(rows).toEqual([
			{ uci: 'e2e4', peluang: '50.0%', bobot: '55.6%', terpilih: '' },
			{ uci: 'd2d4', peluang: '40.0%', bobot: '44.4%', terpilih: '✓' }
		]);
	});
});
