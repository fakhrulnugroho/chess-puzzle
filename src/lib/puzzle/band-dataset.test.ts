import { describe, expect, it } from 'vitest';
import type { SessionPuzzle } from '#lib/api/puzzle.ts';
import {
	bandFilePath,
	buildBandDataset,
	serialize,
	type BandDatasetInput,
	type BandFile
} from './band-dataset.ts';

const puzzle = (id: string, rating: number, extra: Partial<SessionPuzzle> = {}): SessionPuzzle => ({
	id,
	fen: 'f',
	moves: ['e2e4'],
	set: 'all',
	rating,
	...extra
});

type Collection = BandDatasetInput['collections'][number];

const MATES: Collection = {
	slug: 'mates',
	name: 'Mates',
	group: 'tactics',
	bands: [
		{ band: 1500, sessions: [[puzzle('a', 1510), puzzle('b', 1520)], [puzzle('c', 1590)]] },
		{ band: 1400, sessions: [[puzzle('d', 1400)]] }
	]
};

const FORKS: Collection = {
	slug: 'forks',
	name: 'Forks',
	group: 'tactics',
	bands: [{ band: 1500, sessions: [[puzzle('e', 1550, { alternatives: [] })]] }]
};

function input(overrides: Partial<BandDatasetInput> = {}): BandDatasetInput {
	return {
		source: { name: 'Lichess', url: 'https://x', license: 'CC0-1.0' },
		groups: [{ slug: 'tactics', name: 'Taktik' }],
		bands: [
			{ band: 1400, rating: { min: 1400, max: 1499 } },
			{ band: 1500, rating: { min: 1500, max: 1599 } },
			{ band: 1600, rating: { min: 1600, max: 1699 } }
		],
		collections: [MATES, FORKS],
		hash: (text) => `h${text.length}`,
		...overrides
	};
}

describe('buildBandDataset', () => {
	const { catalog, files } = buildBandDataset(input());

	it('menyusun katalog dengan band berisi saja, urut naik', () => {
		expect(catalog).toMatchObject({ version: 3, groups: [{ slug: 'tactics' }] });
		expect(catalog.bands.map((b) => [b.band, b.rating_min, b.rating_max, b.total])).toEqual([
			[1400, 1400, 1499, 1],
			[1500, 1500, 1599, 4]
		]);
		expect(catalog.collections).toEqual([
			{
				collection: 'mates',
				name: 'Mates',
				group: 'tactics',
				bands: [
					{ band: 1400, sessions: 1, total: 1 },
					{ band: 1500, sessions: 2, total: 3 }
				]
			},
			{
				collection: 'forks',
				name: 'Forks',
				group: 'tactics',
				bands: [{ band: 1500, sessions: 1, total: 1 }]
			}
		]);
	});

	it('menulis berkas band dengan path, ukuran, dan hash dari isinya', () => {
		expect(files.map((f) => f.path)).toEqual(catalog.bands.map((b) => b.file));
		const [low, high] = files;
		expect(low.path).toBe(bandFilePath(1400, `h${low.text.length}`));
		expect(catalog.bands[1].bytes).toBe(new TextEncoder().encode(high.text).length);

		const band = JSON.parse(high.text) as BandFile;
		expect(serialize(band)).toBe(high.text);
		expect(band).toEqual({
			version: 3,
			band: 1500,
			collections: [
				{
					collection: 'mates',
					sessions: [[puzzle('a', 1510), puzzle('b', 1520)], [puzzle('c', 1590)]]
				},
				// `alternatives` kosong dibuang.
				{ collection: 'forks', sessions: [[puzzle('e', 1550)]] }
			]
		});
	});

	it.each([
		['grup tidak dikenal', { collections: [{ ...MATES, group: 'endgame' }] }, /grup "endgame"/],
		['koleksi ganda', { collections: [MATES, MATES] }, /koleksi mates: tercantum dua kali/],
		[
			'band tidak dikenal',
			{ collections: [{ ...MATES, bands: [{ band: 900, sessions: [[puzzle('a', 900)]] }] }] },
			/band 900: band tidak dikenal/
		],
		[
			'band ganda di satu koleksi',
			{ collections: [{ ...MATES, bands: [MATES.bands[1], MATES.bands[1]] }] },
			/band 1400: tercantum dua kali/
		],
		['koleksi tanpa band', { collections: [{ ...MATES, bands: [] }] }, /mates: tanpa puzzle/],
		[
			'band tanpa sesi',
			{ collections: [{ ...MATES, bands: [{ band: 1400, sessions: [] }] }] },
			/tidak ada sesi/
		],
		[
			'sesi kosong',
			{ collections: [{ ...MATES, bands: [{ band: 1400, sessions: [[]] }] }] },
			/sesi 1 kosong/
		],
		[
			'puzzle tanpa set',
			{
				collections: [
					{ ...MATES, bands: [{ band: 1400, sessions: [[puzzle('a', 1400, { set: '' })]] }] }
				]
			},
			/tanpa id, fen, moves, atau set/
		],
		[
			'rating di luar band',
			{ collections: [{ ...MATES, bands: [{ band: 1400, sessions: [[puzzle('a', 1500)]] }] }] },
			/puzzle "a" berating 1500 di luar band/
		],
		[
			'id ganda di koleksi lain',
			{
				collections: [MATES, { ...FORKS, bands: [{ band: 1500, sessions: [[puzzle('a', 1550)]] }] }]
			},
			/puzzle "a" sudah ada di mates band 1500 sesi 1/
		],
		[
			'band tidak dimulai di batas bawahnya',
			{ bands: [{ band: 1400, rating: { min: 1450, max: 1499 } }] },
			/band 1400: rentang 1450-1499 tidak sah/
		]
	] as [string, Partial<BandDatasetInput>, RegExp][])(
		'menolak data bila %s',
		(_, data, message) => {
			expect(() => buildBandDataset(input(data))).toThrow(message);
		}
	);
});
