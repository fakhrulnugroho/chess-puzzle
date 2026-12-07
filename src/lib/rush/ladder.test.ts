import { describe, expect, it } from 'vitest';
import type { RushPuzzle } from '#lib/api/puzzle-rush.ts';
import { buildLadder, newSeed, seededRandom } from './ladder';
import type { RushPoolFile } from './pool';

function bucket(min: number, size: number) {
	const puzzles: RushPuzzle[] = Array.from({ length: size }, (_, i) => ({
		id: `l:${min}-${String(i).padStart(2, '0')}`,
		fen: 'fen',
		moves: ['a1a2'],
		rating: min + i
	}));
	return { min, max: min + 99, puzzles };
}

const POOL: RushPoolFile = {
	version: 1,
	source: 'lichess',
	name: 'Lichess',
	url: '',
	license: '',
	upstream_version: '',
	buckets: [bucket(600, 20), bucket(700, 20)],
	ladders: {
		blitz_3m: [
			{ bucket: 0, count: 5 },
			{ bucket: 1, count: 3 }
		],
		blitz_5m: [{ bucket: 0, count: 20 }],
		survival: [{ bucket: 1, count: 4 }]
	}
};

const NONE = new Map<string, string>();

describe('buildLadder', () => {
	it('mengambil sejumlah count per langkah, rating tidak turun, tanpa id ganda', () => {
		const ladder = buildLadder(POOL, 'blitz_3m', NONE, 42);
		expect(ladder).toHaveLength(8);
		expect(ladder.slice(0, 5).every((p) => p.rating < 700)).toBe(true);
		expect(ladder.slice(5).every((p) => p.rating >= 700)).toBe(true);
		for (let i = 1; i < ladder.length; i++) {
			expect(ladder[i].rating).toBeGreaterThanOrEqual(ladder[i - 1].rating);
		}
		expect(new Set(ladder.map((p) => p.id)).size).toBe(8);
	});

	it('seed sama menghasilkan tangga sama; seed lain menghasilkan pilihan lain', () => {
		const ids = (seed: number) => buildLadder(POOL, 'blitz_3m', NONE, seed).map((p) => p.id);
		expect(ids(7)).toEqual(ids(7));
		expect(ids(7)).not.toEqual(ids(8));
		expect(ids(Number.MAX_SAFE_INTEGER)).toHaveLength(8);
	});

	it('menghindari puzzle yang pernah dicoba', () => {
		const tried = new Map(
			POOL.buckets[1].puzzles.slice(0, 16).map((p) => [p.id, '2026-12-01T00:00:00.000Z'])
		);
		const ladder = buildLadder(POOL, 'survival', tried, 1);
		expect(ladder.map((p) => p.id).sort()).toEqual(
			POOL.buckets[1].puzzles.slice(16).map((p) => p.id)
		);
	});

	it('kekurangan diisi puzzle yang paling lama tidak dicoba, lalu urut id', () => {
		const ids = POOL.buckets[1].puzzles.map((p) => p.id);
		const tried = new Map(ids.map((id) => [id, '2026-12-05T00:00:00.000Z']));
		tried.set(ids[9], '2026-12-01T00:00:00.000Z');
		tried.set(ids[5], '2026-12-02T00:00:00.000Z');
		tried.delete(ids[19]);
		const ladder = buildLadder(POOL, 'survival', tried, 3).map((p) => p.id);
		expect(ladder.sort()).toEqual([ids[0], ids[5], ids[9], ids[19]].sort());
	});
});

describe('seededRandom dan newSeed', () => {
	it('menghasilkan bilangan 0 ≤ x < 1 yang berulang untuk seed sama', () => {
		const a = seededRandom(123);
		const b = seededRandom(123);
		const values = Array.from({ length: 50 }, () => a());
		expect(values).toEqual(Array.from({ length: 50 }, () => b()));
		expect(values.every((x) => x >= 0 && x < 1)).toBe(true);
	});

	it('seed baru berupa bilangan bulat aman yang tidak negatif', () => {
		const seed = newSeed({
			getRandomValues: <T extends ArrayBufferView | null>(array: T) => {
				(array as unknown as Uint32Array).set([0xffffffff, 0xffffffff]);
				return array;
			}
		});
		expect(seed).toBe(Number.MAX_SAFE_INTEGER);
	});
});
