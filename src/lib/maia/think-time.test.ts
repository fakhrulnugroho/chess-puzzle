import { describe, expect, it } from 'vitest';
import type { MovePrediction } from './decode.ts';
import {
	MIN_THINK_MS,
	TIME_TROUBLE_MS,
	UNTIMED_MAX_MS,
	UNTIMED_MIN_MS,
	isObvious,
	moveComplexity,
	thinkTimeMs,
	timePressure,
	type ThinkInput
} from './think-time.ts';

function spread(count: number): MovePrediction[] {
	return Array.from({ length: count }, (_, i) => ({ uci: `m${i}`, probability: 1 / count }));
}

/** Enam calon sama kuat: kerumitan 1. */
const COMPLEX = spread(6);
/** Satu langkah cukup unggul tapi belum jelas: kerumitan di bawah ambang berpikir sangat lama. */
const SIMPLE: MovePrediction[] = [
	{ uci: 'a', probability: 0.8 },
	{ uci: 'b', probability: 0.15 },
	{ uci: 'c', probability: 0.05 }
];
const OBVIOUS: MovePrediction[] = [
	{ uci: 'a', probability: 0.9 },
	{ uci: 'b', probability: 0.1 }
];

/** Random yang mengembalikan nilai berurutan, berulang dari awal bila habis. */
function seq(...values: number[]): () => number {
	let i = 0;
	return () => values[i++ % values.length];
}

const fixed = (value: number) => () => value;

function input(overrides: Partial<ThinkInput>): ThinkInput {
	return {
		remainingMs: 300_000,
		incrementMs: 0,
		fullmove: 25,
		moves: COMPLEX,
		playerAvgMs: null,
		...overrides
	};
}

const SAMPLES = [0, 0.01, 0.2, 0.5, 0.8, 0.99];

describe('timePressure', () => {
	it('0 tanpa batas waktu atau saat waktu masih cukup', () => {
		expect(timePressure(null)).toBe(0);
		expect(timePressure(TIME_TROUBLE_MS)).toBe(0);
		expect(timePressure(600_000)).toBe(0);
	});

	it('naik sampai 1 saat waktu habis', () => {
		expect(timePressure(TIME_TROUBLE_MS / 2)).toBeCloseTo(0.5);
		expect(timePressure(0)).toBe(1);
		expect(timePressure(-5)).toBe(1);
	});
});

describe('moveComplexity dan isObvious', () => {
	it('satu langkah legal tidak rumit dan jelas', () => {
		const only = [{ uci: 'a', probability: 1 }];
		expect(moveComplexity(only)).toBe(0);
		expect(isObvious(only)).toBe(true);
	});

	it('peluang yang tersebar rata paling rumit', () => {
		expect(moveComplexity(COMPLEX)).toBeCloseTo(1);
		expect(moveComplexity(spread(30))).toBe(1);
		expect(isObvious(COMPLEX)).toBe(false);
	});

	it('langkah dominan lebih sederhana daripada peluang tersebar', () => {
		expect(moveComplexity(SIMPLE)).toBeLessThan(0.6);
		expect(moveComplexity(OBVIOUS)).toBeLessThan(moveComplexity(SIMPLE));
		expect(isObvious(SIMPLE)).toBe(false);
		expect(isObvious(OBVIOUS)).toBe(true);
	});
});

describe('thinkTimeMs tanpa batas waktu', () => {
	it('selalu di antara 0,5 dan 3 detik', () => {
		for (const moves of [COMPLEX, SIMPLE, OBVIOUS]) {
			for (const r of SAMPLES) {
				const ms = thinkTimeMs(input({ remainingMs: null, moves }), fixed(r));
				expect(ms).toBeGreaterThanOrEqual(UNTIMED_MIN_MS);
				expect(ms).toBeLessThanOrEqual(UNTIMED_MAX_MS);
			}
		}
	});

	it('posisi rumit lebih lama daripada langkah jelas', () => {
		const random = fixed(0.5);
		expect(thinkTimeMs(input({ remainingMs: null, moves: OBVIOUS }), random)).toBe(UNTIMED_MIN_MS);
		expect(thinkTimeMs(input({ remainingMs: null, moves: COMPLEX }), random)).toBeGreaterThan(
			UNTIMED_MIN_MS
		);
	});
});

describe('thinkTimeMs dengan batas waktu', () => {
	it('langkah jelas dijawab dalam 0,3-0,5 detik', () => {
		for (const r of SAMPLES) {
			const ms = thinkTimeMs(input({ moves: OBVIOUS }), fixed(r));
			expect(ms).toBeGreaterThanOrEqual(300);
			expect(ms).toBeLessThanOrEqual(500);
		}
	});

	it('pembukaan lebih cepat daripada tengah partai', () => {
		const random = fixed(0.5);
		const opening = thinkTimeMs(input({ fullmove: 1 }), random);
		const middlegame = thinkTimeMs(input({ fullmove: 25 }), random);
		expect(opening).toBeLessThan(middlegame);
	});

	it('posisi rumit lebih lama daripada posisi sederhana', () => {
		const random = fixed(0.5);
		expect(thinkTimeMs(input({ moves: COMPLEX }), random)).toBeGreaterThan(
			thinkTimeMs(input({ moves: SIMPLE }), random)
		);
	});

	it('tidak pernah melebihi 45 detik atau 20% sisa waktu', () => {
		// 0.01 memicu berpikir sangat lama.
		const random = fixed(0.01);
		expect(thinkTimeMs(input({ remainingMs: 1_800_000 }), random)).toBeLessThanOrEqual(45_000);
		expect(thinkTimeMs(input({ remainingMs: 60_000 }), random)).toBeLessThanOrEqual(12_000);
	});

	it('sesekali berpikir sangat lama, tetapi hanya di posisi rumit', () => {
		const long = thinkTimeMs(input({ moves: COMPLEX }), seq(0.5, 0.5, 0.01, 0));
		const normal = thinkTimeMs(input({ moves: COMPLEX }), seq(0.5, 0.5, 0.5, 0));
		expect(long / normal).toBeCloseTo(3, 2);

		const simpleA = thinkTimeMs(input({ moves: SIMPLE }), seq(0.5, 0.5, 0.01, 0));
		const simpleB = thinkTimeMs(input({ moves: SIMPLE }), seq(0.5, 0.5, 0.5, 0));
		expect(simpleA).toBe(simpleB);
	});

	it('ikut melambat bila pemain berpikir lama, paling banyak 1,5 kali', () => {
		const random = fixed(0.5);
		const base = thinkTimeMs(input({}), random);
		const slowPlayer = thinkTimeMs(input({ playerAvgMs: 120_000 }), random);
		expect(slowPlayer / base).toBeCloseTo(1.5, 2);
	});

	it('tidak ikut dipercepat oleh pemain yang cepat', () => {
		const random = fixed(0.5);
		expect(thinkTimeMs(input({ playerAvgMs: 1_000 }), random)).toBe(thinkTimeMs(input({}), random));
	});

	it('mode panik membuat langkah cepat', () => {
		for (const r of SAMPLES) {
			const ms = thinkTimeMs(input({ remainingMs: 10_000 }), fixed(r));
			expect(ms).toBeGreaterThanOrEqual(MIN_THINK_MS);
			expect(ms).toBeLessThanOrEqual(1_500);
		}
	});

	it('increment ikut dipakai saat panik', () => {
		const random = fixed(0.5);
		const noIncrement = thinkTimeMs(input({ remainingMs: 10_000 }), random);
		const withIncrement = thinkTimeMs(input({ remainingMs: 10_000, incrementMs: 2_000 }), random);
		expect(withIncrement).toBeGreaterThan(noIncrement);
	});

	it('tetap memakai jeda minimum walau sisa waktu lebih sedikit, sehingga bisa kalah waktu', () => {
		expect(thinkTimeMs(input({ remainingMs: 100 }), fixed(0.5))).toBe(MIN_THINK_MS);
	});
});
