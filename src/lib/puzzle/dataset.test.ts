import { describe, expect, it } from 'vitest';
import {
	buildDataset,
	collectionPath,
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

function manifest(provider: string, overrides: Partial<RawManifest> = {}): RawManifest {
	return {
		provider,
		name: provider.toUpperCase(),
		url: `https://${provider}.example`,
		license: 'CC0-1.0',
		groups: [{ slug: 'tactics', name: 'Taktik' }],
		collections: [
			{
				slug: 'mates',
				name: 'Mates',
				group: 'tactics',
				sets: [
					{ slug: 'm1', name: 'Mate in 1', mode: 'solve', count: 2, file: 'mates/m1.jsonl' },
					{ slug: 'm2', name: 'Mate in 2', mode: 'solve', count: 1, file: 'mates/m2.jsonl' }
				]
			}
		],
		...overrides
	};
}

const SETS: Record<string, RawPuzzle[]> = {
	'p/mates/m1.jsonl': [puzzle('p:a', { rating: 1200 }), puzzle('p:b', { rating: 900 })],
	'p/mates/m2.jsonl': [puzzle('p:c', { rating: 1500, difficulty: 0, alternatives: [] })]
};

function sessions(provider = 'p'): RawSessionFile {
	return {
		provider,
		collection: 'mates',
		total: 3,
		sessions: [
			{
				number: 1,
				puzzles: [
					{ id: `${provider}:a`, set: 'm1' },
					{ id: `${provider}:c`, set: 'm2' }
				]
			},
			{ number: 2, puzzles: [{ id: `${provider}:b`, set: 'm1' }] }
		]
	};
}

function input(overrides: Partial<DatasetInput> = {}): DatasetInput {
	return {
		manifests: [manifest('p')],
		readSet: (provider, file) => SETS[`${provider}/${file}`] ?? [],
		sessions: [sessions()],
		...overrides
	};
}

describe('buildDataset', () => {
	it('menyusun katalog dan berkas sesi dengan puzzle yang sudah diresolve', () => {
		const { catalog, collections } = buildDataset(input());
		expect(catalog.providers).toEqual([
			{
				slug: 'p',
				name: 'P',
				url: 'https://p.example',
				license: 'CC0-1.0',
				groups: [{ slug: 'tactics', name: 'Taktik' }]
			}
		]);
		expect(catalog.collections).toEqual([
			{
				provider: 'p',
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
		// Field kosong dan nol dibuang seperti respons api.
		expect(collections[0].sessions[0]).toEqual([
			{ ...puzzle('p:a'), rating: 1200, set: 'm1' },
			{ ...puzzle('p:c'), rating: 1500, set: 'm2' }
		]);
	});

	it('rentang rating dihilangkan bila ada puzzle tanpa rating', () => {
		const readSet = (provider: string, file: string) =>
			file === 'mates/m2.jsonl' ? [puzzle('p:c')] : input().readSet(provider, file);
		const { catalog } = buildDataset(input({ readSet }));
		expect(catalog.collections[0].sessions[0]).toEqual({ number: 1, count: 2 });
	});

	it('provider diurutkan per byte dan provider tanpa sesi tidak ikut', () => {
		const { catalog } = buildDataset({
			manifests: [manifest('p'), manifest('o'), manifest('Z')],
			readSet: (provider, file) =>
				(SETS[`p/${file}`] ?? []).map((item) => ({
					...item,
					id: item.id.replace('p:', `${provider}:`)
				})),
			sessions: [sessions('p'), sessions('o')]
		});
		expect(catalog.providers.map((p) => p.slug)).toEqual(['o', 'p']);
		expect(catalog.collections.map((c) => c.provider)).toEqual(['o', 'p']);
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
			'koleksi sesi tidak ada di katalog',
			input({ sessions: [{ ...sessions(), collection: 'lain' }] }),
			/tidak ada di katalog/
		],
		[
			'grup koleksi tidak dikenal',
			input({
				manifests: [
					manifest('p', {
						collections: [{ ...manifest('p').collections[0], group: 'endgame' }]
					})
				]
			}),
			/grup "endgame" tidak dikenal/
		],
		[
			'mode set tidak didukung',
			input({
				manifests: [
					manifest('p', {
						collections: [
							{
								...manifest('p').collections[0],
								sets: manifest('p').collections[0].sets.map((set) => ({ ...set, mode: 'play' }))
							}
						]
					})
				]
			}),
			/mode "play"/
		]
	])('menolak data bila %s', (_, data, message) => {
		expect(() => buildDataset(data)).toThrow(message);
	});
});

describe('collectionPath', () => {
	it('meng-encode slug', () => {
		expect(collectionPath('other-source', 'mate in 2')).toBe(
			'sessions/other-source/mate%20in%202.json'
		);
	});
});
