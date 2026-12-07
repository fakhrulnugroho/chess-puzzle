import { describe, expect, it } from 'vitest';
import type { RawCollection, RawPuzzle } from '#lib/puzzle/dataset.ts';
import { generateSessions } from './sessions.ts';

function puzzle(id: string, rating?: number): RawPuzzle {
	return { id, fen: 'x', moves: ['a1a2'], rating };
}

/** Koleksi satu set berisi `count` puzzle, rating naik mengikuti nomornya. */
function collection(count: number) {
	const puzzles = Array.from({ length: count }, (_, i) =>
		puzzle(`p${String(i).padStart(3, '0')}`, 1500 + i)
	);
	const raw: RawCollection = {
		slug: 'koleksi',
		name: 'Koleksi',
		group: 'g',
		sets: [{ slug: 's', name: 'S', mode: 'solve', file: 's.jsonl', count }]
	};
	return { raw, read: () => puzzles };
}

const sizes = (count: number, size: number, minLast: number) => {
	const { raw, read } = collection(count);
	return generateSessions('lichess', raw, read, { size, minLast }).sessions.map(
		(s) => s.puzzles.length
	);
};

describe('generateSessions', () => {
	it('memotong per size dan menyisakan sesi terakhir yang lebih pendek', () => {
		expect(sizes(30, 10, 5)).toEqual([10, 10, 10]);
		expect(sizes(25, 10, 5)).toEqual([10, 10, 5]);
	});

	it('menggabungkan sisa yang kurang dari minLast ke sesi sebelumnya', () => {
		expect(sizes(24, 10, 5)).toEqual([10, 14]);
		expect(sizes(23, 10, 5)).toEqual([10, 13]);
		expect(sizes(4, 10, 5)).toEqual([4]);
	});

	it('tidak pernah menggabung bila minLast 0', () => {
		expect(sizes(23, 10, 0)).toEqual([10, 10, 3]);
	});

	it('mengurutkan rating lalu id dan menomori sesi dari 1', () => {
		const set = (file: string, ...puzzles: RawPuzzle[]) => ({ file, puzzles });
		const sets = [
			set('a.jsonl', puzzle('c', 1600), puzzle('a', 1700)),
			// "c" ada juga di set kedua; diambil sekali, dari set pertama. "b" seri rating dengan "d".
			set('b.jsonl', puzzle('c', 1600), puzzle('d', 1650), puzzle('b', 1650))
		];
		const raw: RawCollection = {
			slug: 'koleksi',
			name: 'Koleksi',
			group: 'g',
			sets: sets.map(({ file, puzzles }, i) => ({
				slug: `set-${i}`,
				name: 'S',
				mode: 'solve',
				file,
				count: puzzles.length
			}))
		};

		const file = generateSessions(
			'lichess',
			raw,
			(name) => sets.find((s) => s.file === name)!.puzzles,
			{ size: 2, minLast: 0 }
		);

		expect(file).toEqual({
			provider: 'lichess',
			collection: 'koleksi',
			total: 4,
			sessions: [
				{
					number: 1,
					puzzles: [
						{ id: 'c', set: 'set-0' },
						{ id: 'b', set: 'set-1' }
					]
				},
				{
					number: 2,
					puzzles: [
						{ id: 'd', set: 'set-1' },
						{ id: 'a', set: 'set-0' }
					]
				}
			]
		});
	});

	it('menolak puzzle tanpa rating', () => {
		const { raw } = collection(2);

		expect(() =>
			generateSessions('lichess', raw, () => [puzzle('a', 1500), puzzle('b')], {
				size: 10,
				minLast: 5
			})
		).toThrow('puzzle b tanpa rating');
	});

	it('menolak koleksi kosong dan pengaturan yang tidak sah', () => {
		const { raw } = collection(2);

		expect(() => generateSessions('lichess', raw, () => [], { size: 10, minLast: 5 })).toThrow(
			'tidak punya puzzle'
		);
		expect(() => generateSessions('lichess', raw, () => [], { size: 0, minLast: 0 })).toThrow(
			'sessions.size'
		);
		expect(() => generateSessions('lichess', raw, () => [], { size: 10, minLast: 11 })).toThrow(
			'sessions.minLast'
		);
	});
});
