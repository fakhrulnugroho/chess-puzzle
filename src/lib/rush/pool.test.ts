import { describe, expect, it } from 'vitest';
import type { RushPuzzle } from '#lib/api/puzzle-rush.ts';
import { buildRushPool, type RawRushManifest } from './pool';
import { DATASET_VERSION } from '#lib/puzzle/band-dataset.ts';

const puzzle = (id: string, rating: number): RushPuzzle => ({
	id,
	fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
	moves: ['a1a2'],
	rating
});

function manifest(): RawRushManifest {
	const range = (min: number) => ({ min, max: min + 99 });
	return {
		source: 'lichess',
		name: 'Lichess',
		url: 'https://example.test',
		license: 'CC0-1.0',
		upstream_version: '2026-12-01',
		bucket_width: 100,
		buckets: [
			{ rating: range(600), file: 'a.jsonl', count: 2 },
			{ rating: range(700), file: 'b.jsonl', count: 2 }
		],
		ladders: {
			blitz_3m: [
				{ rating: range(600), count: 1 },
				{ rating: range(700), count: 2 }
			],
			blitz_5m: [{ rating: range(600), count: 2 }],
			survival: [{ rating: range(700), count: 1 }]
		}
	};
}

const BUCKETS: Record<string, RushPuzzle[]> = {
	'a.jsonl': [puzzle('l:a1', 610), puzzle('l:a2', 650)],
	'b.jsonl': [puzzle('l:b1', 700), puzzle('l:b2', 700)]
};

const build = (m = manifest(), files = BUCKETS) =>
	buildRushPool(m, (file) => files[file].map((p) => ({ ...p })));

describe('buildRushPool', () => {
	it('membentuk bucket dan langkah tangga per mode', () => {
		const pool = build();
		expect(pool.version).toBe(DATASET_VERSION);
		expect(pool.buckets.map((b) => [b.min, b.max, b.puzzles.length])).toEqual([
			[600, 699, 2],
			[700, 799, 2]
		]);
		expect(pool.ladders.blitz_3m).toEqual([
			{ bucket: 0, count: 1 },
			{ bucket: 1, count: 2 }
		]);
		expect(pool.ladders.survival).toEqual([{ bucket: 1, count: 1 }]);
	});

	it('menolak bucket yang tidak bersambung', () => {
		const m = manifest();
		m.buckets[1].rating = { min: 800, max: 899 };
		expect(() => build(m)).toThrow('sesudah bucket sebelumnya');
	});

	it('menolak rating di luar bucket, urutan salah, dan id ganda', () => {
		expect(() => build(manifest(), { ...BUCKETS, 'a.jsonl': [puzzle('l:a1', 710)] })).toThrow(
			'di luar bucket'
		);
		expect(() =>
			build(manifest(), { ...BUCKETS, 'b.jsonl': [puzzle('l:b2', 700), puzzle('l:b1', 700)] })
		).toThrow('urutan salah');
		expect(() =>
			build(manifest(), { ...BUCKETS, 'b.jsonl': [puzzle('l:a1', 700), puzzle('l:b2', 700)] })
		).toThrow('sudah ada');
	});

	it('menolak jumlah puzzle yang tidak sama dengan manifest', () => {
		const m = manifest();
		m.buckets[0].count = 3;
		expect(() => build(m)).toThrow('manifest 3');
	});

	it('menolak tangga yang tidak sah', () => {
		const m = manifest();
		m.ladders.blitz_3m = [m.ladders.blitz_3m[1], m.ladders.blitz_3m[0]];
		expect(() => build(m)).toThrow('sesudah langkah sebelumnya');

		const unknown = manifest();
		unknown.ladders.blitz_5m = [{ rating: { min: 900, max: 999 }, count: 1 }];
		expect(() => build(unknown)).toThrow('bukan bucket pool');

		const tooMany = manifest();
		tooMany.ladders.survival = [{ rating: { min: 700, max: 799 }, count: 3 }];
		expect(() => build(tooMany)).toThrow('count harus 1 sampai 2');

		const missing = manifest();
		delete (missing.ladders as Record<string, unknown>).survival;
		expect(() => build(missing)).toThrow('ladders.survival tidak ada');
	});
});
