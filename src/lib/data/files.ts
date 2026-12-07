// Pemuat berkas data statis di `static/data/` (dibuat `yarn build-data`). Berkas tidak berubah
// selama aplikasi terbuka, jadi tiap berkas diambil sekali lalu disimpan di memori; dipakai bersama
// oleh katalog latihan dan pool Puzzle Rush.

import { DATASET_VERSION } from '#lib/puzzle/band-dataset.ts';

/** Sesi, berkas data, atau isi lain yang diminta tidak ada. */
export class DataNotFoundError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'DataNotFoundError';
	}
}

export interface DataFilesOptions {
	fetch: typeof fetch;
	/** URL berkas dari path relatif terhadap `static/data/`. */
	url: (path: string) => string;
}

export interface DataFiles {
	/**
	 * Isi berkas `path`. Menolak dengan `DataNotFoundError` bila berkasnya tidak ada, dan dengan
	 * `Error` biasa bila gagal dimuat atau versinya bukan `DATASET_VERSION`.
	 */
	load<T extends { version: number }>(path: string): Promise<T>;
}

export function createDataFiles(options: DataFilesOptions): DataFiles {
	// Permintaan yang gagal dibuang dari cache agar bisa dicoba lagi.
	const files = new Map<string, Promise<unknown>>();

	return {
		load<T extends { version: number }>(path: string): Promise<T> {
			let promise = files.get(path) as Promise<T> | undefined;
			if (!promise) {
				// Tanpa `signal`: satu pengambilan dipakai bersama beberapa pemanggil.
				promise = options.fetch(options.url(path)).then(async (response) => {
					if (response.status === 404) throw new DataNotFoundError(`Data ${path} tidak ada.`);
					if (!response.ok) throw new Error(`Gagal memuat data ${path}: HTTP ${response.status}.`);
					const data = (await response.json()) as T;
					if (data.version !== DATASET_VERSION) {
						throw new Error(
							`Versi data ${path} ${data.version}, aplikasi butuh ${DATASET_VERSION}.`
						);
					}
					return data;
				});
				promise.catch(() => files.delete(path));
				files.set(path, promise);
			}
			return promise;
		}
	};
}
