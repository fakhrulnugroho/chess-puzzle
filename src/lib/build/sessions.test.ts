import { describe, expect, it } from 'vitest';
import { generateSessions } from './sessions.ts';

const puzzle = (id: string, rating?: number) => ({ id, rating });

/** `count` puzzle dengan rating naik mengikuti nomornya. */
const puzzles = (count: number) =>
	Array.from({ length: count }, (_, i) => puzzle(`p${String(i).padStart(3, '0')}`, 1500 + i));

const sizes = (count: number, size: number, minLast: number) =>
	generateSessions('koleksi band 1400', puzzles(count), { size, minLast }).map((s) => s.length);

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

	it('mengurutkan rating lalu id dan mempertahankan isi puzzle', () => {
		const list = [
			{ id: 'c', rating: 1600, set: 'as-white' },
			{ id: 'a', rating: 1700, set: 'as-black' },
			// "b" seri rating dengan "d", jadi diurut menurut id.
			{ id: 'd', rating: 1650, set: 'as-white' },
			{ id: 'b', rating: 1650, set: 'as-black' }
		];

		expect(generateSessions('koleksi', list, { size: 2, minLast: 0 })).toEqual([
			[list[0], list[3]],
			[list[2], list[1]]
		]);
	});

	it('menolak puzzle tanpa rating', () => {
		expect(() =>
			generateSessions('koleksi band 1400', [puzzle('a', 1500), puzzle('b')], {
				size: 10,
				minLast: 5
			})
		).toThrow('koleksi band 1400: puzzle b tanpa rating');
	});

	it('menolak daftar kosong dan pengaturan yang tidak sah', () => {
		const one = [puzzle('a', 1500)];

		expect(() => generateSessions('koleksi', [], { size: 10, minLast: 5 })).toThrow(
			'koleksi tidak punya puzzle'
		);
		expect(() => generateSessions('koleksi', one, { size: 0, minLast: 0 })).toThrow(
			'sessions.size'
		);
		expect(() => generateSessions('koleksi', one, { size: 10, minLast: 11 })).toThrow(
			'sessions.minLast'
		);
	});
});
