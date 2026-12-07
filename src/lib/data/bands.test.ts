import { describe, expect, it, vi } from 'vitest';
import type { BandFile, CatalogBand } from '#lib/puzzle/band-dataset.ts';
import { createBandStore } from './bands.ts';
import { DataNotFoundError } from './files.ts';

/** Cache API tiruan secukupnya: satu cache berkunci URL. */
class FakeCache {
	readonly entries = new Map<string, string>();

	match(url: string) {
		const text = this.entries.get(url);
		return Promise.resolve(text === undefined ? undefined : new Response(text));
	}

	async put(url: string, response: Response) {
		this.entries.set(url, await response.text());
	}

	delete(key: string | Request) {
		return Promise.resolve(this.entries.delete(typeof key === 'string' ? key : key.url));
	}

	keys() {
		return Promise.resolve([...this.entries.keys()].map((url) => new Request(url)));
	}
}

const BASE = 'https://app.test/data/';
const entry = (band: number, hash = 'aaaa1111'): CatalogBand => ({
	band,
	rating_min: band,
	rating_max: band + 199,
	file: `bands/${band}.${hash}.json`,
	bytes: 10,
	total: 1
});
const file = (band: number, version = 3): BandFile => ({ version, band, collections: [] });

function setup(files: Record<string, unknown> = {}, cache: FakeCache | null = new FakeCache()) {
	const fetch = vi.fn((url: string) => {
		const path = url.slice(BASE.length);
		if (!(path in files)) return Promise.resolve(new Response('', { status: 404 }));
		return Promise.resolve(new Response(JSON.stringify(files[path])));
	});
	const caches = cache
		? ({ open: () => Promise.resolve(cache) } as unknown as CacheStorage)
		: undefined;
	const store = createBandStore({
		fetch: fetch as unknown as typeof globalThis.fetch,
		url: (path) => `${BASE}${path}`,
		caches
	});
	return { store, fetch, cache, caches };
}

describe('createBandStore', () => {
	const band = entry(1200);

	it('mengambil berkas sekali, menyimpannya, lalu membacanya dari cache', async () => {
		const { store, fetch, cache } = setup({ [band.file]: file(1200) });

		expect(await store.load(band)).toEqual(file(1200));
		expect(cache!.entries.has(`${BASE}${band.file}`)).toBe(true);
		expect(await store.has(band)).toBe(true);

		// Pemuat lain (mis. sesudah aplikasi dibuka ulang) membaca dari cache tanpa jaringan.
		const again = createBandStore({
			fetch: () => Promise.reject(new TypeError('offline')),
			url: (path) => `${BASE}${path}`,
			caches: { open: () => Promise.resolve(cache) } as unknown as CacheStorage
		});
		expect(await again.load(band)).toEqual(file(1200));
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('memakai satu pengambilan untuk pemuatan yang bersamaan', async () => {
		const { store, fetch } = setup({ [band.file]: file(1200) });

		await Promise.all([store.load(band), store.load(band)]);

		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('menolak berkas yang tidak ada, versi lain, atau band lain tanpa menyimpannya', async () => {
		const { store, cache } = setup({
			[entry(600).file]: file(600, 2),
			[entry(800).file]: file(1000)
		});

		await expect(store.load(band)).rejects.toBeInstanceOf(DataNotFoundError);
		await expect(store.load(entry(600))).rejects.toThrow('aplikasi butuh 3');
		await expect(store.load(entry(800))).rejects.toThrow('bukan band 800');
		expect(cache!.entries.size).toBe(0);
	});

	it('mengambil ulang sesudah gagal, dan mengganti salinan cache yang rusak', async () => {
		const files: Record<string, unknown> = {};
		const { store, cache } = setup(files);
		await expect(store.load(band)).rejects.toBeInstanceOf(DataNotFoundError);

		files[band.file] = file(1200);
		cache!.entries.set(`${BASE}${band.file}`, '{rusak');

		expect(await store.load(band)).toEqual(file(1200));
		expect(JSON.parse(cache!.entries.get(`${BASE}${band.file}`)!)).toEqual(file(1200));
	});

	it('menghapus satu band, dan membuang band yang tidak lagi disebut katalog', async () => {
		const old = entry(1200, 'oldhash0');
		const files = { [band.file]: file(1200), [old.file]: file(1200), [entry(400).file]: file(400) };
		const { store, cache } = setup(files);
		await Promise.all([store.load(band), store.load(old), store.load(entry(400))]);

		await store.remove(entry(400));
		expect(await store.has(entry(400))).toBe(false);

		await store.prune([band]);
		expect([...cache!.entries.keys()]).toEqual([`${BASE}${band.file}`]);
	});

	it('tetap memuat tanpa Cache API, tanpa menyimpan', async () => {
		const { store, fetch } = setup({ [band.file]: file(1200) }, null);

		expect(await store.load(band)).toEqual(file(1200));
		expect(await store.has(band)).toBe(false);
		await store.prune([]);
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
