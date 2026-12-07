import { describe, expect, it } from 'vitest';
import { TopRows } from './lichess.ts';
import { better, type LichessRow } from './row.ts';

function row(id: string, popularity: number, plays: number): LichessRow {
	return {
		id,
		fen: 'x',
		moves: 'e2e4 e7e5',
		rating: 1500,
		ratingDeviation: 50,
		popularity,
		plays,
		themes: '',
		openingTags: ''
	};
}

describe('TopRows', () => {
	it('sama dengan mengurut semua baris lalu mengambil limit teratas', () => {
		// Urutan masuk diacak secara tetap; popularitas dan jumlah main sengaja banyak yang seri.
		const rows = Array.from({ length: 200 }, (_, i) =>
			row(`p${(i * 37) % 200}`, 80 + ((i * 7) % 11), 1000 + ((i * 13) % 5))
		);
		const top = new TopRows(15);
		for (const item of rows) top.push(item);

		expect(top.sorted()).toEqual([...rows].sort(better).slice(0, 15));
	});

	it('mengembalikan semua baris bila jumlahnya di bawah limit', () => {
		const top = new TopRows(5);
		top.push(row('b', 90, 1000));
		top.push(row('a', 95, 1000));

		expect(top.sorted().map((r) => r.id)).toEqual(['a', 'b']);
	});

	it('menolak limit yang bukan bilangan bulat positif', () => {
		expect(() => new TopRows(0)).toThrow('limit minimal 1');
	});
});
