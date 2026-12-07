// Sumber katalog, sesi, dan puzzle dari berkas statis `static/data/` (lihat `band-dataset.ts`),
// tanpa memanggil server: katalog lewat `DataFiles`, isi sesi lewat berkas band di `BandStore`.
// Bentuk hasilnya sama dengan respons api lama agar halaman tidak perlu tahu asal datanya. Status
// latihan per sesi (selesai berapa kali, run yang berjalan) bukan bagian data statis; nilainya
// diminta dari `getStats`.

import type { RequestOptions } from '#lib/api/http.ts';
import {
	formatSessionRef,
	type PracticeSession,
	type PracticeSessionActiveRun,
	type PracticeSessionCatalog,
	type PracticeSessionRef,
	type Puzzle
} from '#lib/api/puzzle.ts';
import type { BandStore } from '#lib/data/bands.ts';
import { DataNotFoundError, type DataFiles } from '#lib/data/files.ts';
import type { SessionStats } from '#lib/practice/summary.ts';
import {
	CATALOG_PATH,
	type BandCatalogFile,
	type BandFile,
	type CatalogBand
} from './band-dataset.ts';

export { DataNotFoundError };

/** Koleksi dan band asal puzzle sebuah run. */
export interface CollectionBandRef {
	collection: string;
	band: number;
}

export interface LocalPuzzleApiOptions {
	files: DataFiles;
	bands: BandStore;
	getStats: (options?: RequestOptions) => Promise<SessionStats>;
}

/**
 * Menggabungkan katalog statis dan berkas satu band dengan status latihan. Koleksi mengikuti urutan
 * katalog dan hanya yang punya sesi di band itu. `active_run` hanya diisi bila sesinya ada di band
 * ini, sama seperti server untuk sesi yang tidak ada.
 */
export function buildSessionCatalog(
	catalog: BandCatalogFile,
	file: BandFile,
	stats: SessionStats
): PracticeSessionCatalog {
	const sessionsOf = new Map(file.collections.map((c) => [c.collection, c.sessions]));
	let activeRun: PracticeSessionActiveRun | null = null;
	const collections = catalog.collections.flatMap((collection) => {
		const sessions = sessionsOf.get(collection.collection);
		if (!sessions) return [];
		let active = false;
		const infos = sessions.map((puzzles, index) => {
			const ref = { collection: collection.collection, band: file.band, number: index + 1 };
			const run = stats.activeRun;
			const isActive =
				run !== null &&
				run.collection === ref.collection &&
				run.band === ref.band &&
				run.number === ref.number;
			if (isActive) {
				active = true;
				activeRun = run;
			}
			return {
				number: ref.number,
				count: puzzles.length,
				completed_runs: stats.completed.get(formatSessionRef(ref)) ?? 0,
				active: isActive
			};
		});
		return [
			{
				collection: collection.collection,
				name: collection.name,
				group: collection.group,
				total: infos.reduce((sum, info) => sum + info.count, 0),
				active,
				sessions: infos
			}
		];
	});
	return {
		band: file.band,
		source: catalog.source,
		groups: catalog.groups,
		active_run: activeRun,
		collections
	};
}

export function createLocalPuzzleApi(options: LocalPuzzleApiOptions) {
	let pruned = false;

	/** Katalog terbaru; sekali per sesi aplikasi, berkas band lama dibuang dari perangkat. */
	async function loadCatalog(): Promise<BandCatalogFile> {
		const catalog = await options.files.load<BandCatalogFile>(CATALOG_PATH);
		if (!pruned) {
			pruned = true;
			// Pembersihan pelengkap: gagalnya tidak mengganggu pemuatan.
			options.bands.prune(catalog.bands).catch(() => {});
		}
		return catalog;
	}

	function entryOf(catalog: BandCatalogFile, band: number): CatalogBand {
		const entry = catalog.bands.find((item) => item.band === band);
		if (!entry) throw new DataNotFoundError(`Level ${band} tidak ada.`);
		return entry;
	}

	async function loadBand(band: number): Promise<BandFile> {
		return options.bands.load(entryOf(await loadCatalog(), band));
	}

	return {
		/** Katalog statis apa adanya: daftar band beserta ukurannya, grup, dan koleksi. */
		getCatalog: () => loadCatalog(),

		/**
		 * Katalog sesi band `band`. Berkas band dimuat lebih dulu bila belum ada di perangkat;
		 * `DataNotFoundError` bila band itu tidak ada di katalog.
		 */
		getSessionCatalog: async (
			band: number,
			requestOptions?: RequestOptions
		): Promise<PracticeSessionCatalog> => {
			const [catalog, stats] = await Promise.all([loadCatalog(), options.getStats(requestOptions)]);
			const file = await options.bands.load(entryOf(catalog, band));
			return buildSessionCatalog(catalog, file, stats);
		},

		/** Band katalog yang berkasnya sudah tersimpan di perangkat. */
		storedBands: async (): Promise<Set<number>> => {
			const catalog = await loadCatalog();
			const stored = await Promise.all(catalog.bands.map((entry) => options.bands.has(entry)));
			return new Set(catalog.bands.filter((_, index) => stored[index]).map((entry) => entry.band));
		},

		/**
		 * Unduh berkas band `band` ke perangkat tanpa memuat katalog sesinya; tidak mengunduh ulang
		 * bila sudah tersimpan. `DataNotFoundError` bila band itu tidak ada di katalog.
		 */
		downloadBand: async (band: number): Promise<void> => {
			await loadBand(band);
		},

		/** Hapus berkas band `band` dari perangkat; band itu diunduh lagi saat dibuka. */
		removeBand: async (band: number): Promise<void> => {
			await options.bands.remove(entryOf(await loadCatalog(), band));
		},

		/** Satu sesi beserta puzzle-nya; `DataNotFoundError` bila koleksi, band, atau nomornya tidak ada. */
		getSession: async (ref: PracticeSessionRef): Promise<PracticeSession> => {
			const file = await loadBand(ref.band);
			const sessions = file.collections.find((c) => c.collection === ref.collection)?.sessions;
			const puzzles = Number.isInteger(ref.number) ? sessions?.[ref.number - 1] : undefined;
			if (!sessions || !puzzles) {
				throw new DataNotFoundError(`Sesi ${formatSessionRef(ref)} tidak ada.`);
			}
			return {
				collection: ref.collection,
				band: ref.band,
				number: ref.number,
				session_count: sessions.length,
				puzzles
			};
		},

		/**
		 * Puzzle `id` dari koleksi dan band asalnya, atau `null` bila tidak ada lagi (dataset dibangun
		 * ulang). Berkas band dimuat utuh sekali, jadi puzzle berikutnya di run yang sama tidak
		 * mengambil ulang.
		 */
		getPuzzle: async (ref: CollectionBandRef, id: string): Promise<Puzzle | null> => {
			let file: BandFile;
			try {
				file = await loadBand(ref.band);
			} catch (error) {
				if (error instanceof DataNotFoundError) return null;
				throw error;
			}
			const sessions = file.collections.find((c) => c.collection === ref.collection)?.sessions;
			for (const session of sessions ?? []) {
				const found = session.find((puzzle) => puzzle.id === id);
				if (found) {
					// eslint-disable-next-line @typescript-eslint/no-unused-vars
					const { set, ...puzzle } = found;
					return puzzle;
				}
			}
			return null;
		}
	};
}

export type LocalPuzzleApi = ReturnType<typeof createLocalPuzzleApi>;
