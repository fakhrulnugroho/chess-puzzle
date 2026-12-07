import { describe, expect, it } from 'vitest';
import {
	BAND_KEY,
	bandLabel,
	bandName,
	bandPiece,
	bandShortName,
	bandSummaries,
	bandTier,
	formatBytes,
	parseBand,
	readBand,
	saveBand
} from './band.ts';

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

describe('nama dan ringkasan band', () => {
	it.each([
		[400, 'Pion'],
		[600, 'Pion'],
		[800, 'Kuda'],
		[1199, 'Kuda'],
		[1200, 'Gajah'],
		[1600, 'Benteng'],
		[2000, 'Menteri'],
		[2200, 'Menteri'],
		[2400, 'Raja'],
		[2800, 'Raja']
	])('bandTier(%d) = %s', (band, name) => {
		expect(bandTier(band)).toBe(name);
	});

	it.each([
		[400, 'pawn'],
		[800, 'knight'],
		[1200, 'bishop'],
		[1799, 'rook'],
		[2000, 'queen'],
		[2800, 'king']
	])('bandPiece(%d) = %s', (band, piece) => {
		expect(bandPiece(band)).toBe(piece);
	});

	it('bandShortName menggabungkan tingkat dan batas bawah', () => {
		expect(bandShortName(1200)).toBe('Gajah 1200');
	});

	it('bandName menggabungkan tingkat dan rentang', () => {
		expect(bandName({ band: 1200, rating_min: 1200, rating_max: 1399 })).toBe('Gajah · 1200–1399');
	});

	it('bandSummaries menghitung koleksi per band, termasuk band tanpa koleksi', () => {
		const band = (value: number) => ({
			band: value,
			rating_min: value,
			rating_max: value + 199,
			file: `bands/${value}.json`,
			bytes: 1000,
			total: 10
		});
		const entry = (value: number) => ({ band: value, sessions: 1, total: 10 });
		const summaries = bandSummaries({
			bands: [band(400), band(600), band(800)],
			collections: [
				{ collection: 'a', name: 'A', group: 'g', bands: [entry(400), entry(600)] },
				{ collection: 'b', name: 'B', group: 'g', bands: [entry(400)] }
			]
		});
		expect(summaries.map((item) => [item.band, item.collections])).toEqual([
			[400, 2],
			[600, 1],
			[800, 0]
		]);
		expect(summaries[0]).toMatchObject({ file: 'bands/400.json', bytes: 1000 });
	});

	it.each([
		[400, '1 KB'],
		[63_027, '63 KB'],
		[99_499, '99 KB'],
		[100_000, '0,1 MB'],
		[721_012, '0,7 MB'],
		[1_323_274, '1,3 MB']
	])('formatBytes(%d) = %s', (bytes, text) => {
		expect(formatBytes(bytes)).toBe(text);
	});
});
