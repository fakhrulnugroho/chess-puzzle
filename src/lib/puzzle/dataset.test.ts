import { describe, expect, it } from 'vitest';
import {
	buildDataset,
	collectionPath,
	DATASET_VERSION,
	type DatasetInput,
	type RawManifest,
	type RawPuzzle,
	type RawSessionFile
} from './dataset.ts';

const puzzle = (id: string, extra: Partial<RawPuzzle> = {}): RawPuzzle => ({
	id,
	fen: '8/8/8/8/8/8/8/8 w - - 0 1',
	moves: ['a1a2'],
	...extra
});

const SOURCE = { name: 'Lichess', url: 'https://lichess.example', license: 'CC0-1.0' };

const MATES = {
	slug: 'mates',
	name: 'Mates',
	group: 'tactics',
	sets: [
		{ slug: 'm1', name: 'Mate in 1', count: 2, file: 'mates/m1.jsonl' },
		{ slug: 'm2', name: 'Mate in 2', count: 1, file: 'mates/m2.jsonl' }
	]
};

function manifest(overrides: Partial<RawManifest> = {}): RawManifest {
	return {
		groups: [{ slug: 'tactics', name: 'Taktik' }],
		collections: [MATES],
		...overrides
	};
}

const SETS: Record<string, RawPuzzle[]> = {
	'mates/m1.jsonl': [puzzle('p:a', { rating: 1200 }), puzzle('p:b', { rating: 900 })],
	'mates/m2.jsonl': [puzzle('p:c', { rating: 1500, difficulty: 0, alternatives: [] })]
};

function sessions(): RawSessionFile {
	return {
		collection: 'mates',
		total: 3,
		sessions: [
			{
				number: 1,
				puzzles: [
					{ id: 'p:a', set: 'm1' },
					{ id: 'p:c', set: 'm2' }
				]
			},
			{ number: 2, puzzles: [{ id: 'p:b', set: 'm1' }] }
		]
	};
}

function input(overrides: Partial<DatasetInput> = {}): DatasetInput {
	return {
		source: SOURCE,
		manifest: manifest(),
		readSet: (file) => SETS[file] ?? [],
		sessions: [sessions()],
		...overrides
	};
}

describe('buildDataset', () => {
	it('menyusun katalog dan berkas sesi dengan puzzle yang sudah diresolve', () => {
		const { catalog, collections } = buildDataset(input());
		expect(catalog.version).toBe(DATASET_VERSION);
		expect(catalog.source).toEqual(SOURCE);
		expect(catalog.groups).toEqual([{ slug: 'tactics', name: 'Taktik' }]);
		expect(catalog.collections).toEqual([
			{
				collection: 'mates',
				name: 'Mates',
				group: 'tactics',
				total: 3,
				sessions: [
					{ number: 1, count: 2, rating_min: 1200, rating_max: 1500 },
					{ number: 2, count: 1, rating_min: 900, rating_max: 900 }
				]
			}
		]);
		expect(collections).toHaveLength(1);
		expect(collections[0]).toMatchObject({ version: DATASET_VERSION, collection: 'mates' });
		// Field kosong dan nol dibuang.
		expect(collections[0].sessions[0]).toEqual([
			{ ...puzzle('p:a'), rating: 1200, set: 'm1' },
			{ ...puzzle('p:c'), rating: 1500, set: 'm2' }
		]);
	});

	it('rentang rating dihilangkan bila ada puzzle tanpa rating', () => {
		const readSet = (file: string) =>
			file === 'mates/m2.jsonl' ? [puzzle('p:c')] : input().readSet(file);
		const { catalog } = buildDataset(input({ readSet }));
		expect(catalog.collections[0].sessions[0]).toEqual({ number: 1, count: 2 });
	});

	it('koleksi mengikuti urutan manifest dan koleksi tanpa sesi tidak ikut', () => {
		const other = (slug: string) => ({ ...MATES, slug });
		const sessionsOf = (collection: string) => ({ ...sessions(), collection });
		const { catalog, collections } = buildDataset(
			input({
				manifest: manifest({ collections: [other('z'), other('a'), other('m')] }),
				sessions: [sessionsOf('a'), sessionsOf('z')]
			})
		);
		expect(catalog.collections.map((c) => c.collection)).toEqual(['z', 'a']);
		expect(collections.map((c) => c.collection)).toEqual(['z', 'a']);
	});

	it.each([
		[
			'jumlah set tidak sama dengan manifest',
			input({ readSet: () => [puzzle('p:a')] }),
			/manifest 2 puzzle/
		],
		[
			'sesi tidak bernomor urut',
			input({
				sessions: [{ ...sessions(), sessions: [{ ...sessions().sessions[1], number: 3 }] }]
			}),
			/bernomor 3/
		],
		[
			'puzzle tidak ada di set yang disebut',
			input({
				sessions: [
					{
						...sessions(),
						sessions: [{ number: 1, puzzles: [{ id: 'p:a', set: 'm2' }] }],
						total: 1
					}
				]
			}),
			/tidak ada di set "m2"/
		],
		[
			'puzzle muncul di dua sesi',
			input({
				sessions: [
					{
						...sessions(),
						total: 2,
						sessions: [
							{ number: 1, puzzles: [{ id: 'p:a', set: 'm1' }] },
							{ number: 2, puzzles: [{ id: 'p:a', set: 'm1' }] }
						]
					}
				]
			}),
			/ada di sesi 1 dan 2/
		],
		['total tidak cocok', input({ sessions: [{ ...sessions(), total: 4 }] }), /total 4/],
		[
			'koleksi sesi tidak ada di manifest',
			input({ sessions: [{ ...sessions(), collection: 'lain' }] }),
			/tidak ada di manifest/
		],
		[
			'grup koleksi tidak dikenal',
			input({ manifest: manifest({ collections: [{ ...MATES, group: 'endgame' }] }) }),
			/grup "endgame" tidak dikenal/
		],
		[
			'koleksi tercantum dua kali',
			input({ manifest: manifest({ collections: [MATES, MATES] }) }),
			/koleksi mates: tercantum dua kali/
		],
		[
			'sesi koleksi tercantum dua kali',
			input({ sessions: [sessions(), sessions()] }),
			/sesi mates: tercantum dua kali/
		]
	])('menolak data bila %s', (_, data, message) => {
		expect(() => buildDataset(data)).toThrow(message);
	});
});

describe('collectionPath', () => {
	it('meng-encode slug', () => {
		expect(collectionPath('mate in 2')).toBe('sessions/mate%20in%202.json');
	});
});
