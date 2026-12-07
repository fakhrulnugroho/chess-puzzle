import { describe, expect, it } from 'vitest';
import { BAND_KEY, bandLabel, parseBand, readBand, saveBand } from './band.ts';

function memoryStorage(initial: Record<string, string> = {}) {
	const items = new Map(Object.entries(initial));
	return {
		items,
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value)
	};
}

const blocked = {
	getItem: () => {
		throw new Error('diblokir');
	},
	setItem: () => {
		throw new Error('diblokir');
	}
};

describe('band pilihan', () => {
	it.each([
		['1200', 1200],
		['400', 400],
		[null, null],
		['', null],
		['0', null],
		['-200', null],
		['01200', null],
		['12.5', null],
		['abc', null]
	])('parseBand(%j) → %j', (value, expected) => {
		expect(parseBand(value)).toBe(expected);
	});

	it('menyimpan lalu membaca kembali dengan kunci berprefiks chess-coach', () => {
		const storage = memoryStorage();
		saveBand(1600, storage);

		expect(storage.items.get(BAND_KEY)).toBe('1600');
		expect(BAND_KEY.startsWith('chess-coach:')).toBe(true);
		expect(readBand(storage)).toBe(1600);
	});

	it('localStorage yang diblokir dianggap belum memilih dan tidak menggagalkan simpan', () => {
		expect(readBand(blocked)).toBeNull();
		expect(() => saveBand(1200, blocked)).not.toThrow();
	});

	it('label rentang band', () => {
		expect(bandLabel({ rating_min: 1200, rating_max: 1399 })).toBe('1200–1399');
	});
});
