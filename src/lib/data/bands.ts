// Berkas band (`static/data/bands/<band>.<hash>.json`) di perangkat. Berkas band tidak ikut
// precache aplikasi: ia diambil saat pertama dibutuhkan lalu disimpan di Cache API, jadi band yang
// pernah dibuka tetap bisa dimainkan offline. Nama berkas memuat hash isinya, jadi salinan di cache
// tidak pernah basi; berkas yang tidak lagi disebut katalog dibuang lewat `prune`.

import { DATASET_VERSION, type BandFile, type CatalogBand } from '#lib/puzzle/band-dataset.ts';
import { DataNotFoundError } from './files.ts';

/** Nama cache berkas band di Cache API. */
export const BAND_CACHE_NAME = 'chess-coach-bands';

export interface BandStoreOptions {
	fetch: typeof fetch;
	/** URL berkas dari path relatif terhadap `static/data/`. */
	url: (path: string) => string;
	/**
	 * Cache API perangkat. Tanpa ini (mis. konteks tidak aman) berkas tetap dimuat dari jaringan,
	 * tetapi tidak disimpan untuk offline.
	 */
	caches?: CacheStorage;
	cacheName?: string;
}

export interface BandStore {
	/**
	 * Isi berkas band `entry`: dari cache bila ada, selain itu dari jaringan lalu disimpan. Menolak
	 * dengan `DataNotFoundError` bila berkasnya tidak ada, dan dengan `Error` biasa bila gagal dimuat
	 * atau isinya bukan band itu. Gagal mengambil saat offline menolak dengan `TypeError` dari `fetch`.
	 */
	load(entry: CatalogBand): Promise<BandFile>;
	/** Berkas band `entry` sudah tersimpan di perangkat. */
	has(entry: CatalogBand): Promise<boolean>;
	/** Hapus berkas band `entry` dari perangkat. */
	remove(entry: CatalogBand): Promise<void>;
	/** Hapus semua berkas band yang tidak disebut `entries` (katalog terbaru). */
	prune(entries: readonly CatalogBand[]): Promise<void>;
}

/** URL lengkap, karena kunci Cache API selalu berupa URL lengkap. */
function absolute(url: string): string {
	return new URL(url, globalThis.location?.href).href;
}

function check(data: BandFile, entry: CatalogBand, url: string): BandFile {
	if (data.version !== DATASET_VERSION) {
		throw new Error(`Versi data ${url} ${data.version}, aplikasi butuh ${DATASET_VERSION}.`);
	}
	if (data.band !== entry.band) throw new Error(`Berkas ${url} bukan band ${entry.band}.`);
	return data;
}

export function createBandStore(options: BandStoreOptions): BandStore {
	const cacheName = options.cacheName ?? BAND_CACHE_NAME;
	/** Pemuatan per path berkas, dipakai bersama; yang gagal dibuang agar bisa dicoba lagi. */
	const loads = new Map<string, Promise<BandFile>>();

	const urlOf = (entry: CatalogBand) => absolute(options.url(entry.file));

	/** Cache berkas band, atau `null` bila Cache API tidak tersedia atau tidak bisa dibuka. */
	async function open(): Promise<Cache | null> {
		if (!options.caches) return null;
		try {
			return await options.caches.open(cacheName);
		} catch {
			return null;
		}
	}

	async function fromCache(cache: Cache, entry: CatalogBand, url: string) {
		const response = await cache.match(url);
		if (!response) return null;
		try {
			return check((await response.json()) as BandFile, entry, url);
		} catch {
			// Salinan rusak atau bukan band ini: buang dan ambil ulang.
			await cache.delete(url);
			return null;
		}
	}

	async function fetchBand(entry: CatalogBand): Promise<BandFile> {
		const url = urlOf(entry);
		const cache = await open();
		const cached = cache ? await fromCache(cache, entry, url) : null;
		if (cached) return cached;

		const response = await options.fetch(url);
		if (response.status === 404) throw new DataNotFoundError(`Data ${entry.file} tidak ada.`);
		if (!response.ok) {
			throw new Error(`Gagal memuat data ${entry.file}: HTTP ${response.status}.`);
		}
		const text = await response.text();
		const data = check(JSON.parse(text) as BandFile, entry, url);
		if (cache) {
			// Gagal menyimpan (mis. ruang penuh) tidak menggagalkan latihan; band dimuat ulang nanti.
			await cache
				.put(url, new Response(text, { headers: { 'content-type': 'application/json' } }))
				.catch(() => {});
		}
		return data;
	}

	return {
		load(entry) {
			let promise = loads.get(entry.file);
			if (!promise) {
				promise = fetchBand(entry);
				promise.catch(() => loads.delete(entry.file));
				loads.set(entry.file, promise);
			}
			return promise;
		},

		async has(entry) {
			const cache = await open();
			return cache ? (await cache.match(urlOf(entry))) !== undefined : false;
		},

		async remove(entry) {
			loads.delete(entry.file);
			const cache = await open();
			await cache?.delete(urlOf(entry));
		},

		async prune(entries) {
			const keep = new Set(entries.map(urlOf));
			for (const [file] of loads) {
				if (!entries.some((entry) => entry.file === file)) loads.delete(file);
			}
			const cache = await open();
			if (!cache) return;
			for (const request of await cache.keys()) {
				if (!keep.has(request.url)) await cache.delete(request);
			}
		}
	};
}
