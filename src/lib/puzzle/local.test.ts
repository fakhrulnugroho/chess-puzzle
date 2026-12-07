import { describe, expect, it, vi } from 'vitest';
import { DATASET_VERSION } from './band-dataset.ts';
import type { CatalogFile, CollectionFile } from './dataset.ts';
import { buildSessionCatalog, createLocalPuzzleApi, DataNotFoundError } from './local.ts';
import { EMPTY_STATS, type SessionStats } from '#lib/practice/summary.ts';
import { createDataFiles } from '#lib/data/files.ts';

const CATALOG: CatalogFile = {
	version: DATASET_VERSION,
	source: { name: 'Lichess', url: 'https://lichess.example', license: 'CC0-1.0' },
	groups: [{ slug: 'tactics', name: 'Taktik' }],
	collections: [
		{
			collection: 'mates',
			name: 'Mates',
			group: 'tactics',
			total: 3,
			sessions: [
				{ number: 1, count: 2, rating_min: 900, rating_max: 1200 },
				{ number: 2, count: 1 }
			]
		}
	]
};

const PUZZLE_A = { id: 'p:a', fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: ['a1a2'] };

const MATES: CollectionFile = {
	version: DATASET_VERSION,
	collection: 'mates',
	sessions: [
		[
			{ ...PUZZLE_A, set: 'm1' },
			{ ...PUZZLE_A, id: 'p:b', set: 'm1' }
		],
		[{ ...PUZZLE_A, id: 'p:c', set: 'm2' }]
	]
};

const STATS: SessionStats = {
	completed: new Map([['mates/2', 3]]),
	activeRun: { id: 7, collection: 'mates', number: 1 }
};

function fakeFetch(files: Record<string, unknown>) {
	// `url` di api() selalu menghasilkan string, jadi input fetch palsu ini string.
	return vi.fn((input: string) => {
		const body = files[input.replace('/data/', '')];
		return Promise.resolve(
			body === undefined
				? new Response('not found', { status: 404 })
				: new Response(JSON.stringify(body), { status: 200 })
		);
	});
}

function api(files: Record<string, unknown>, stats: SessionStats = STATS) {
	const fetch = fakeFetch(files);
	const local = createLocalPuzzleApi({
		files: createDataFiles({
			fetch: fetch as unknown as typeof globalThis.fetch,
			url: (path) => `/data/${path}`
		}),
		getStats: () => Promise.resolve(stats)
	});
	return { fetch, local };
}

const FILES = { 'catalog.json': CATALOG, 'sessions/mates.json': MATES };

describe('buildSessionCatalog', () => {
	it('menempelkan status latihan ke tiap sesi', () => {
		const catalog = buildSessionCatalog(CATALOG, STATS);
		expect(catalog.active_run).toEqual(STATS.activeRun);
		expect(catalog.collections[0]).toMatchObject({ active: true, total: 3 });
		expect(catalog.collections[0].sessions).toEqual([
			{ number: 1, count: 2, rating_min: 900, rating_max: 1200, completed_runs: 0, active: true },
			{ number: 2, count: 1, completed_runs: 3, active: false }
		]);
	});

	it('run aktif di sesi yang tidak ada di katalog diabaikan', () => {
		const stats = {
			...EMPTY_STATS,
			activeRun: { id: 1, collection: 'mates', number: 9 }
		};
		const catalog = buildSessionCatalog(CATALOG, stats);
		expect(catalog.active_run).toBeNull();
		expect(catalog.collections[0].active).toBe(false);
	});
});

describe('createLocalPuzzleApi', () => {
	it('getSessionCatalog menggabungkan berkas katalog dengan status', async () => {
		const { local } = api(FILES);
		const catalog = await local.getSessionCatalog();
		expect(catalog.source).toEqual(CATALOG.source);
		expect(catalog.groups).toEqual(CATALOG.groups);
		expect(catalog.collections[0].sessions[1].completed_runs).toBe(3);
	});

	it('getSession mengembalikan puzzle sesi beserta jumlah sesi koleksi', async () => {
		const { local } = api(FILES);
		await expect(local.getSession({ collection: 'mates', number: 2 })).resolves.toEqual({
			collection: 'mates',
			number: 2,
			session_count: 2,
			puzzles: MATES.sessions[1]
		});
	});

	it('getSession menolak nomor atau koleksi yang tidak ada', async () => {
		const { local } = api(FILES);
		await expect(local.getSession({ collection: 'mates', number: 3 })).rejects.toBeInstanceOf(
			DataNotFoundError
		);
		await expect(local.getSession({ collection: 'lain', number: 1 })).rejects.toBeInstanceOf(
			DataNotFoundError
		);
	});

	it('getPuzzle mencari di koleksi, tanpa field set, dan memuat berkasnya sekali', async () => {
		const { local, fetch } = api(FILES);
		const ref = { collection: 'mates' };
		await expect(local.getPuzzle(ref, 'p:c')).resolves.toEqual({ ...PUZZLE_A, id: 'p:c' });
		await expect(local.getPuzzle(ref, 'p:a')).resolves.toEqual(PUZZLE_A);
		await expect(local.getPuzzle(ref, 'p:x')).resolves.toBeNull();
		await expect(local.getPuzzle({ collection: 'lain' }, 'p:a')).resolves.toBeNull();
		expect(fetch.mock.calls.filter(([url]) => url.endsWith('mates.json'))).toHaveLength(1);
	});

	it('kegagalan selain 404 ditolak dan bisa dicoba lagi', async () => {
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValueOnce(new Response('', { status: 500 }))
			.mockResolvedValue(new Response(JSON.stringify(MATES)));
		const local = createLocalPuzzleApi({
			files: createDataFiles({ fetch, url: (p) => p }),
			getStats: () => Promise.resolve(EMPTY_STATS)
		});
		const ref = { collection: 'mates' };
		await expect(local.getPuzzle(ref, 'p:a')).rejects.toThrow('HTTP 500');
		await expect(local.getPuzzle(ref, 'p:a')).resolves.toEqual(PUZZLE_A);
	});

	it('menolak berkas dengan versi data berbeda', async () => {
		const { local } = api({ ...FILES, 'catalog.json': { ...CATALOG, version: 99 } });
		await expect(local.getSessionCatalog()).rejects.toThrow('Versi data');
	});
});
