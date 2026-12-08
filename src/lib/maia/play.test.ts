import { describe, expect, it } from 'vitest';
import {
	DEFAULT_LEVEL,
	DIFFICULTIES,
	MAIA_LEVELS,
	NORMAL_SAMPLING,
	PANIC_ELO_DROP,
	PANIC_SAMPLING,
	chooseMove,
	difficultyOf,
	drawMove,
	eloUnderPressure,
	maiaOpponentLabel,
	nearestDifficulty,
	samplingFor
} from './play.ts';

const MOVES = [
	{ uci: 'e2e4', probability: 0.45 },
	{ uci: 'd2d4', probability: 0.3 },
	{ uci: 'g1f3', probability: 0.25 }
];

// Dua langkah teratas berjumlah tepat 0.9, sehingga ekornya dibuang pada sampling normal.
const WITH_TAIL = [
	{ uci: 'e2e4', probability: 0.5 },
	{ uci: 'd2d4', probability: 0.4 },
	{ uci: 'a2a3', probability: 0.05 },
	{ uci: 'h2h4', probability: 0.05 }
];

const PLAIN = { topP: 1, temperature: 1 };

describe('MAIA_LEVELS', () => {
	it('berisi 600 sampai 2600 dengan langkah 100', () => {
		expect(MAIA_LEVELS).toHaveLength(21);
		expect(MAIA_LEVELS[0]).toBe(600);
		expect(MAIA_LEVELS.at(-1)).toBe(2600);
		expect(MAIA_LEVELS.every((elo, i) => i === 0 || elo - MAIA_LEVELS[i - 1] === 100)).toBe(true);
	});
});

describe('DIFFICULTIES', () => {
	it('berisi Mudah, Sedang, Sulit dengan Elo dari MAIA_LEVELS yang urut naik', () => {
		expect(DIFFICULTIES.map((d) => [d.label, d.elo])).toEqual([
			['Mudah', 1000],
			['Sedang', 1500],
			['Sulit', 2000]
		]);
		expect(DIFFICULTIES.every((d) => MAIA_LEVELS.includes(d.elo))).toBe(true);
	});

	it('level bawaan adalah salah satu kesulitan', () => {
		expect(difficultyOf(DEFAULT_LEVEL)?.id).toBe('medium');
	});
});

describe('difficultyOf', () => {
	it('mengenali Elo kesulitan dan menolak Elo lain', () => {
		expect(difficultyOf(1000)?.id).toBe('easy');
		expect(difficultyOf(2000)?.id).toBe('hard');
		expect(difficultyOf(1700)).toBeNull();
	});
});

describe('maiaOpponentLabel', () => {
	it('nama kesulitan, atau Elo untuk partai lama', () => {
		expect(maiaOpponentLabel(1500)).toBe('Maia Sedang');
		expect(maiaOpponentLabel(1700)).toBe('Maia 1700');
	});
});

describe('nearestDifficulty', () => {
	it.each([
		[600, 'easy'],
		[1200, 'easy'],
		[1250, 'easy'],
		[1300, 'medium'],
		[1700, 'medium'],
		[1800, 'hard'],
		[2600, 'hard']
	])('Elo %i jadi %s', (elo, id) => {
		expect(nearestDifficulty(elo).id).toBe(id);
	});
});

describe('chooseMove', () => {
	it('memilih acak sesuai peluang kumulatif', () => {
		expect(chooseMove(MOVES, PLAIN, () => 0)).toBe('e2e4');
		expect(chooseMove(MOVES, PLAIN, () => 0.44)).toBe('e2e4');
		expect(chooseMove(MOVES, PLAIN, () => 0.5)).toBe('d2d4');
		expect(chooseMove(MOVES, PLAIN, () => 0.8)).toBe('g1f3');
	});

	it('tetap acak di sepanjang partai, bukan hanya di pembukaan', () => {
		expect(chooseMove(MOVES, NORMAL_SAMPLING, () => 0.8)).toBe('g1f3');
	});

	it('membuang langkah di luar batas topP', () => {
		const picks = [0, 0.3, 0.6, 0.9, 0.9999].map((r) =>
			chooseMove(WITH_TAIL, NORMAL_SAMPLING, () => r)
		);
		expect(new Set(picks)).toEqual(new Set(['e2e4', 'd2d4']));
	});

	it('selalu menyertakan langkah teratas walau topP lebih kecil dari peluangnya', () => {
		expect(chooseMove(MOVES, { topP: 0.1, temperature: 1 }, () => 0.99)).toBe('e2e4');
	});

	it('temperature di atas 1 menaikkan peluang langkah yang lebih lemah', () => {
		// Pada temperature 1, r = 0.55 masih jatuh ke e2e4 (0.5 dari 0.9).
		expect(chooseMove(WITH_TAIL, NORMAL_SAMPLING, () => 0.55)).toBe('e2e4');
		expect(chooseMove(WITH_TAIL, { topP: 0.9, temperature: 3 }, () => 0.55)).toBe('d2d4');
	});

	it('sampling panik ikut mempertimbangkan ekor sebaran', () => {
		expect(chooseMove(WITH_TAIL, PANIC_SAMPLING, () => 0.88)).toBe('a2a3');
	});

	it('jatuh ke langkah terakhir bila jumlah bobot meleset karena pembulatan', () => {
		const rounded = [
			{ uci: 'e2e4', probability: 0.5 },
			{ uci: 'd2d4', probability: 0.4999 }
		];
		expect(chooseMove(rounded, PLAIN, () => 0.99999999)).toBe('d2d4');
	});

	it('menolak prediksi tanpa langkah', () => {
		expect(() => chooseMove([])).toThrow();
	});
});

describe('drawMove', () => {
	it('mencatat langkah yang lolos topP dan banyaknya yang dibuang', () => {
		const draw = drawMove(WITH_TAIL, NORMAL_SAMPLING, () => 0);
		expect(draw.kept.map((move) => move.uci)).toEqual(['e2e4', 'd2d4']);
		expect(draw.discarded).toBe(2);
	});

	it('menormalisasi bobot sesudah temperature hingga berjumlah 1', () => {
		const plain = drawMove(WITH_TAIL, NORMAL_SAMPLING, () => 0);
		expect(plain.weights[0]).toBeCloseTo(0.5 / 0.9);
		expect(plain.weights[1]).toBeCloseTo(0.4 / 0.9);

		const hot = drawMove(MOVES, { topP: 1, temperature: 2 }, () => 0);
		expect(hot.weights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1);
		// Temperature di atas 1 meratakan sebaran: langkah teratas kehilangan bobot.
		expect(hot.weights[0]).toBeLessThan(0.45);
	});

	it('memakai satu angka acak dan memilih sama dengan chooseMove', () => {
		for (const r of [0, 0.3, 0.55, 0.88, 0.9999]) {
			let calls = 0;
			const random = () => {
				calls += 1;
				return r;
			};
			const draw = drawMove(WITH_TAIL, PANIC_SAMPLING, random);
			expect(calls).toBe(1);
			expect(draw.roll).toBe(r);
			expect(draw.uci).toBe(chooseMove(WITH_TAIL, PANIC_SAMPLING, () => r));
		}
	});

	it('menolak prediksi tanpa langkah', () => {
		expect(() => drawMove([])).toThrow();
	});
});

describe('samplingFor', () => {
	it('normal saat tenang dan paling longgar saat panik penuh', () => {
		expect(samplingFor(0)).toEqual(NORMAL_SAMPLING);
		expect(samplingFor(1).topP).toBeCloseTo(PANIC_SAMPLING.topP);
		expect(samplingFor(1).temperature).toBeCloseTo(PANIC_SAMPLING.temperature);
	});

	it('berada di antara keduanya dan dibatasi ke rentang 0..1', () => {
		const half = samplingFor(0.5);
		expect(half.topP).toBeGreaterThan(NORMAL_SAMPLING.topP);
		expect(half.topP).toBeLessThan(PANIC_SAMPLING.topP);
		expect(samplingFor(-1)).toEqual(samplingFor(0));
		expect(samplingFor(2)).toEqual(samplingFor(1));
	});
});

describe('eloUnderPressure', () => {
	it('turun paling banyak PANIC_ELO_DROP dan tidak di bawah level terendah', () => {
		expect(eloUnderPressure(1500, 0)).toBe(1500);
		expect(eloUnderPressure(1500, 1)).toBe(1500 - PANIC_ELO_DROP);
		expect(eloUnderPressure(1500, 0.5)).toBe(1500 - PANIC_ELO_DROP / 2);
		expect(eloUnderPressure(600, 1)).toBe(600);
	});
});
