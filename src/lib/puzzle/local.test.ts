import { describe, expect, it, vi } from 'vitest';
import { createBandStore } from '#lib/data/bands.ts';
import { createDataFiles } from '#lib/data/files.ts';
import { EMPTY_STATS, type SessionStats } from '#lib/practice/summary.ts';
import { DATASET_VERSION, type BandCatalogFile, type BandFile } from './band-dataset.ts';
import { buildSessionCatalog, createLocalPuzzleApi, DataNotFoundError } from './local.ts';

const BAND_FILE = 'bands/1200.h1.json';

const CATALOG: BandCatalogFile = {
	version: DATASET_VERSION,
	source: { name: 'Lichess', url: 'https://lichess.example', license: 'CC0-1.0' },
	groups: [{ slug: 'tactics', name: 'Taktik' }],
	bands: [
		{ band: 1200, rating_min: 1200, rating_max: 1399, file: BAND_FILE, bytes: 100, total: 4 },
		// Ada di katalog, tetapi berkasnya hilang.
		{
			band: 1400,
			rating_min: 1400,
			rating_max: 1599,
			file: 'bands/1400.h2.json',
			bytes: 1,
			total: 1
		}
	],
	collections: [
		{
			collection: 'forks',
			name: 'Forks',
			group: 'tactics',
			bands: [{ band: 1400, sessions: 1, total: 1 }]
		},
		{
			collection: 'mates',
			name: 'Mates',
			group: 'tactics',
			bands: [{ band: 1200, sessions: 2, total: 3 }]
		},
		{
			collection: 'pins',
			name: 'Pins',
			group: 'tactics',
			bands: [{ band: 1200, sessions: 1, total: 1 }]
		}
	]
};

const PUZZLE_A = { id: 'p:a', fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: ['a1a2'], rating: 1250 };

const BAND: BandFile = {
	version: DATASET_VERSION,
	band: 1200,
	collections: [
		{
			collection: 'mates',
			sessions: [
				[
					{ ...PUZZLE_A, set: 'm1' },
					{ ...PUZZLE_A, id: 'p:b', set: 'm1' }
				],
				[{ ...PUZZLE_A, id: 'p:c', set: 'm2' }]
			]
		},
		{ collection: 'pins', sessions: [[{ ...PUZZLE_A, id: 'p:d', set: 'all' }]] }
	]
};

const STATS: SessionStats = {
	completed: new Map([
		['mates/1200/2', 3],
		// Sesi bernomor sama di band lain tidak ikut.
		['mates/1400/1', 5]
	]),
	activeRun: { id: 7, collection: 'mates', band: 1200, number: 1 }
};

const BASE = 'https://app.test/data/';

function fakeFetch(files: Record<string, unknown>) {
	return vi.fn((input: string) => {
		const body = files[input.slice(BASE.length)];
		return Promise.resolve(
			body === undefined
				? new Response('not found', { status: 404 })
				: new Response(JSON.stringify(body), { status: 200 })
		);
	});
}

function api(files: Record<string, unknown>, stats: SessionStats = STATS) {
	const fetch = fakeFetch(files) as unknown as typeof globalThis.fetch;
	const url = (path: string) => `${BASE}${path}`;
	const bands = createBandStore({ fetch, url });
	const prune = vi.spyOn(bands, 'prune');
	const has = vi.spyOn(bands, 'has');
	const remove = vi.spyOn(bands, 'remove');
	const local = createLocalPuzzleApi({
		files: createDataFiles({ fetch, url }),
		bands,
		getStats: () => Promise.resolve(stats)
	});
	return { fetch: fetch as unknown as ReturnType<typeof fakeFetch>, local, prune, has, remove };
}

const FILES = { 'catalog.json': CATALOG, [BAND_FILE]: BAND };

describe('buildSessionCatalog', () => {
	it('hanya koleksi di band itu, dengan jumlah puzzle dan status latihan tiap sesi', () => {
		const catalog = buildSessionCatalog(CATALOG, BAND, STATS);

		expect(catalog.band).toBe(1200);
		expect(catalog.active_run).toEqual(STATS.activeRun);
		expect(catalog.collections.map((c) => [c.collection, c.total, c.active])).toEqual([
			['mates', 3, true],
			['pins', 1, false]
		]);
		expect(catalog.collections[0].sessions).toEqual([
			{ number: 1, count: 2, completed_runs: 0, active: true },
			{ number: 2, count: 1, completed_runs: 3, active: false }
		]);
	});

	it('run aktif di band lain atau di sesi yang tidak ada diabaikan', () => {
		for (const activeRun of [
			{ id: 1, collection: 'mates', band: 1400, number: 1 },
			{ id: 1, collection: 'mates', band: 1200, number: 9 }
		]) {
			const catalog = buildSessionCatalog(CATALOG, BAND, { ...EMPTY_STATS, activeRun });
			expect(catalog.active_run).toBeNull();
			expect(catalog.collections[0].active).toBe(false);
		}
	});
});

describe('createLocalPuzzleApi', () => {
	it('getSessionCatalog memuat berkas band dan membersihkan cache band lama sekali', async () => {
		const { local, prune } = api(FILES);

		const catalog = await local.getSessionCatalog(1200);
		expect(catalog.source).toEqual(CATALOG.source);
		expect(catalog.groups).toEqual(CATALOG.groups);
		expect(catalog.collections[0].sessions[1].completed_runs).toBe(3);

		await local.getCatalog();
		expect(prune).toHaveBeenCalledTimes(1);
		expect(prune).toHaveBeenCalledWith(CATALOG.bands);
	});

	it('getSessionCatalog menolak band yang tidak ada di katalog atau berkasnya hilang', async () => {
		const { local } = api(FILES);

		await expect(local.getSessionCatalog(600)).rejects.toBeInstanceOf(DataNotFoundError);
		await expect(local.getSessionCatalog(1400)).rejects.toBeInstanceOf(DataNotFoundError);
	});

	it('getSession mengembalikan puzzle sesi beserta jumlah sesi koleksi di band itu', async () => {
		const { local } = api(FILES);

		await expect(local.getSession({ collection: 'mates', band: 1200, number: 2 })).resolves.toEqual(
			{
				collection: 'mates',
				band: 1200,
				number: 2,
				session_count: 2,
				puzzles: BAND.collections[0].sessions[1]
			}
		);
	});

	it('getSession menolak nomor, koleksi, atau band yang tidak ada', async () => {
		const { local } = api(FILES);

		for (const ref of [
			{ collection: 'mates', band: 1200, number: 3 },
			{ collection: 'forks', band: 1200, number: 1 },
			{ collection: 'mates', band: 600, number: 1 }
		]) {
			await expect(local.getSession(ref)).rejects.toBeInstanceOf(DataNotFoundError);
		}
	});

	it('getPuzzle mencari di koleksi dan band asal, tanpa field set, dan memuat berkasnya sekali', async () => {
		const { local, fetch } = api(FILES);
		const ref = { collection: 'mates', band: 1200 };

		await expect(local.getPuzzle(ref, 'p:c')).resolves.toEqual({ ...PUZZLE_A, id: 'p:c' });
		await expect(local.getPuzzle(ref, 'p:a')).resolves.toEqual(PUZZLE_A);
		await expect(local.getPuzzle(ref, 'p:x')).resolves.toBeNull();
		// Puzzle koleksi lain tidak dicari.
		await expect(local.getPuzzle(ref, 'p:d')).resolves.toBeNull();
		await expect(local.getPuzzle({ collection: 'mates', band: 600 }, 'p:a')).resolves.toBeNull();
		expect(fetch.mock.calls.filter(([url]) => url.endsWith(BAND_FILE))).toHaveLength(1);
	});

	it('kegagalan selain 404 ditolak dan bisa dicoba lagi', async () => {
		const fetch = vi.fn((input: string) => {
			if (input.endsWith('catalog.json')) return Promise.resolve(Response.json(CATALOG));
			return Promise.resolve(new Response('', { status: 500 }));
		});
		const url = (path: string) => `${BASE}${path}`;
		const local = createLocalPuzzleApi({
			files: createDataFiles({ fetch: fetch as unknown as typeof globalThis.fetch, url }),
			bands: createBandStore({ fetch: fetch as unknown as typeof globalThis.fetch, url }),
			getStats: () => Promise.resolve(EMPTY_STATS)
		});
		const ref = { collection: 'mates', band: 1200 };

		await expect(local.getPuzzle(ref, 'p:a')).rejects.toThrow('HTTP 500');
		fetch.mockImplementation((input: string) =>
			Promise.resolve(Response.json(input.endsWith('catalog.json') ? CATALOG : BAND))
		);
		await expect(local.getPuzzle(ref, 'p:a')).resolves.toEqual(PUZZLE_A);
	});

	it('storedBands hanya memuat band katalog yang tersimpan di perangkat', async () => {
		const { local, has } = api(FILES);
		has.mockImplementation((entry) => Promise.resolve(entry.band === 1400));

		await expect(local.storedBands()).resolves.toEqual(new Set([1400]));
		expect(has).toHaveBeenCalledTimes(CATALOG.bands.length);
	});

	it('downloadBand memuat berkas band sekali, dan menolak band yang tidak ada', async () => {
		const { local, fetch } = api(FILES);

		await local.downloadBand(1200);
		await local.downloadBand(1200);
		await local.getSessionCatalog(1200);
		expect(fetch.mock.calls.filter(([input]) => input.endsWith(BAND_FILE))).toHaveLength(1);
		await expect(local.downloadBand(1000)).rejects.toBeInstanceOf(DataNotFoundError);
	});

	it('removeBand menghapus berkas band dari perangkat lalu memuatnya ulang saat dibuka', async () => {
		const { local, fetch, remove } = api(FILES);

		await local.downloadBand(1200);
		await local.removeBand(1200);
		expect(remove).toHaveBeenCalledWith(CATALOG.bands[0]);
		await local.getSessionCatalog(1200);
		expect(fetch.mock.calls.filter(([input]) => input.endsWith(BAND_FILE))).toHaveLength(2);
		await expect(local.removeBand(1000)).rejects.toBeInstanceOf(DataNotFoundError);
	});

	it('menolak katalog dengan versi data berbeda', async () => {
		const { local } = api({ ...FILES, 'catalog.json': { ...CATALOG, version: 99 } });

		await expect(local.getSessionCatalog(1200)).rejects.toThrow('Versi data');
	});
});
