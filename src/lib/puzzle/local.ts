// Sumber katalog, sesi, dan puzzle dari berkas statis `static/data/` (lihat `dataset.ts`),
// tanpa memanggil server. Bentuk hasilnya sama dengan respons api lama agar halaman tidak perlu
// tahu asal datanya. Status latihan per sesi (selesai berapa kali, run yang
// berjalan) bukan bagian data statis; nilainya diminta dari `getStats`.

import type { RequestOptions } from '#lib/api/http.ts';
import {
	formatSessionRef,
	type PracticeSession,
	type PracticeSessionActiveRun,
	type PracticeSessionCatalog,
	type PracticeSessionRef,
	type Puzzle
} from '#lib/api/puzzle.ts';
import { DataNotFoundError, type DataFiles } from '#lib/data/files.ts';
import type { SessionStats } from '#lib/practice/summary.ts';
import { CATALOG_PATH, collectionPath, type CatalogFile, type CollectionFile } from './dataset.ts';

export { DataNotFoundError };

/** Koleksi dalam satu provider; cukup untuk mencari puzzle sebuah run. */
export interface CollectionRef {
	provider: string;
	collection: string;
}

export interface LocalPuzzleApiOptions {
	files: DataFiles;
	getStats: (options?: RequestOptions) => Promise<SessionStats>;
}

/**
 * Menggabungkan katalog statis dengan status latihan. `active_run` hanya diisi bila sesinya ada di
 * katalog, sama seperti server.
 */
export function buildSessionCatalog(
	catalog: CatalogFile,
	stats: SessionStats
): PracticeSessionCatalog {
	let activeRun: PracticeSessionActiveRun | null = null;
	const collections = catalog.collections.map((collection) => {
		let active = false;
		const sessions = collection.sessions.map((session) => {
			const ref = {
				provider: collection.provider,
				collection: collection.collection,
				number: session.number
			};
			const run = stats.activeRun;
			const isActive =
				run !== null &&
				run.provider === ref.provider &&
				run.collection === ref.collection &&
				run.number === ref.number;
			if (isActive) {
				active = true;
				activeRun = run;
			}
			return {
				...session,
				completed_runs: stats.completed.get(formatSessionRef(ref)) ?? 0,
				active: isActive
			};
		});
		return {
			provider: collection.provider,
			collection: collection.collection,
			name: collection.name,
			group: collection.group,
			total: collection.total,
			active,
			sessions
		};
	});
	return { providers: catalog.providers, active_run: activeRun, collections };
}

export function createLocalPuzzleApi(options: LocalPuzzleApiOptions) {
	const load = <T extends { version: number }>(path: string) => options.files.load<T>(path);

	const loadCollection = ({ provider, collection }: CollectionRef) =>
		load<CollectionFile>(collectionPath(provider, collection));

	return {
		getSessionCatalog: async (requestOptions?: RequestOptions) => {
			const [catalog, stats] = await Promise.all([
				load<CatalogFile>(CATALOG_PATH),
				options.getStats(requestOptions)
			]);
			return buildSessionCatalog(catalog, stats);
		},

		/** Satu sesi beserta puzzle-nya; `DataNotFoundError` bila koleksi atau nomornya tidak ada. */
		getSession: async (ref: PracticeSessionRef): Promise<PracticeSession> => {
			const file = await loadCollection(ref);
			const puzzles = file.sessions[ref.number - 1];
			if (!Number.isInteger(ref.number) || !puzzles) {
				throw new DataNotFoundError(`Sesi ${formatSessionRef(ref)} tidak ada.`);
			}
			return {
				provider: file.provider,
				collection: file.collection,
				number: ref.number,
				session_count: file.sessions.length,
				puzzles
			};
		},

		/**
		 * Puzzle `id` dari koleksi asalnya, atau `null` bila tidak ada lagi (dataset dibangun ulang).
		 * Koleksi dimuat utuh sekali, jadi puzzle berikutnya di run yang sama tidak mengambil ulang.
		 */
		getPuzzle: async (ref: CollectionRef, id: string): Promise<Puzzle | null> => {
			let file: CollectionFile;
			try {
				file = await loadCollection(ref);
			} catch (error) {
				if (error instanceof DataNotFoundError) return null;
				throw error;
			}
			for (const session of file.sessions) {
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
