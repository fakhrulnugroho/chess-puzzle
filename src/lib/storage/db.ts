// Database IndexedDB aplikasi. Semua data yang dicatat di perangkat ada di sini, dan tidak ada
// salinannya di tempat lain. Skema hanya boleh berubah lewat versi baru di `upgrade`: tambahkan
// cabang `oldVersion < N` baru, jangan ubah cabang lama, karena perangkat bisa melompati versi.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { MaiaGameRecord } from '#lib/api/maia-games.ts';
import type { PracticeRun } from '#lib/api/practice.ts';
import type { RushRun } from '#lib/api/puzzle-rush.ts';
import type { RankedChallenge } from '#lib/api/ranked.ts';

export const DB_NAME = 'skaq';
export const DB_VERSION = 6;

/** Run latihan seperti tersimpan: `PracticeRun` tanpa `summary`, yang dihitung saat dibaca. */
export type StoredPracticeRun = Omit<PracticeRun, 'summary'>;

/** Run yang belum punya `id`; nilainya diberikan IndexedDB saat disimpan. */
export type NewPracticeRun = Omit<StoredPracticeRun, 'id'>;

/** Run latihan versi 1 sampai 3, sebelum sesi punya band. */
export type LegacyPracticeRun = Omit<StoredPracticeRun, 'band'>;

/** Run Puzzle Rush yang sudah selesai, seperti tersimpan. */
export type StoredRushRun = RushRun;

/** Run Puzzle Rush yang belum punya `id`. */
export type NewRushRun = Omit<StoredRushRun, 'id'>;

/** Satu tahap Ranked beserta semua game-nya, seperti tersimpan. */
export type StoredRankedChallenge = RankedChallenge;

/** Tahap Ranked yang belum punya `id`. */
export type NewRankedChallenge = Omit<StoredRankedChallenge, 'id'>;

/** Partai main bebas yang sudah selesai, seperti tersimpan. */
export type StoredMaiaGame = MaiaGameRecord;

/** Partai main bebas yang belum punya `id`. */
export type NewMaiaGame = Omit<StoredMaiaGame, 'id'>;

export interface PuzzleDb extends DBSchema {
	/** Run latihan versi 1 sampai 3; tidak dibaca lagi (lihat cabang versi 4 di `upgrade`). */
	practice_runs: {
		key: number;
		value: LegacyPracticeRun;
		indexes: {
			/** `[collection, session_number]`. */
			session: [string, number];
			status: string;
		};
	};
	practice_band_runs: {
		key: number;
		value: StoredPracticeRun;
		indexes: {
			/** `[collection, band, session_number]`. */
			session: [string, number, number];
			status: string;
		};
	};
	rush_runs: {
		key: number;
		value: StoredRushRun;
		indexes: {
			/** Unik: kunci idempoten run buatan klien. */
			client_run_id: string;
		};
	};
	ranked_challenges: {
		key: number;
		value: StoredRankedChallenge;
		indexes: {
			status: string;
			stage: string;
		};
	};
	maia_games: {
		key: number;
		value: StoredMaiaGame;
		indexes: {
			/** Unik: kunci idempoten partai buatan klien. */
			client_game_id: string;
		};
	};
}

export type PuzzleDatabase = IDBPDatabase<PuzzleDb>;

/** `name` hanya diganti di test, agar tiap test memakai database sendiri. */
export function openPuzzleDb(name: string = DB_NAME): Promise<PuzzleDatabase> {
	return openDB<PuzzleDb>(name, DB_VERSION, {
		upgrade(db, oldVersion, _newVersion, transaction) {
			if (oldVersion < 1) {
				const runs = db.createObjectStore('practice_runs', { keyPath: 'id', autoIncrement: true });
				runs.createIndex('session', ['provider', 'collection', 'session_number']);
				runs.createIndex('status', 'status');
			}
			if (oldVersion < 2) {
				const runs = db.createObjectStore('rush_runs', { keyPath: 'id', autoIncrement: true });
				runs.createIndex('client_run_id', 'client_run_id', { unique: true });
			}
			if (oldVersion < 3) {
				// Data puzzle hanya dari Lichess, jadi sesi cukup dikenali dari koleksi dan nomornya:
				// index sesi dibuat ulang tanpa `provider`, dan field itu dibuang dari run lama.
				const runs = transaction.objectStore('practice_runs');
				runs.deleteIndex('session');
				runs.createIndex('session', ['collection', 'session_number']);
				(async () => {
					let cursor = await runs.openCursor();
					while (cursor) {
						if ('provider' in cursor.value) {
							const run: LegacyPracticeRun & { provider?: unknown } = { ...cursor.value };
							delete run.provider;
							await cursor.update(run);
						}
						cursor = await cursor.continue();
					}
				})().catch(() => {
					// Request yang gagal sudah membatalkan upgrade; galat lain membatalkannya di sini, jadi
					// database tetap di versi lama dan `openPuzzleDb` menolak.
					try {
						transaction.abort();
					} catch {
						// Transaksi sudah batal.
					}
				});
			}
			if (oldVersion < 4) {
				// Sesi kini dikenali dari koleksi, band rating, dan nomornya, dan isi semua sesi berubah
				// bersama data per band. Run lama tidak bisa dipetakan ke sesi baru, jadi dibuang: run
				// disimpan di store baru. Store lama hanya dihapus bila cabang versi 3 tidak ikut berjalan
				// di upgrade ini, karena cabang itu masih menelusuri store lama secara asinkron dan
				// menghapusnya di tengah jalan bisa membatalkan seluruh upgrade. Perangkat dari versi di
				// bawah 3 (dan database baru) menyimpan store lama yang tidak dibaca lagi.
				const runs = db.createObjectStore('practice_band_runs', {
					keyPath: 'id',
					autoIncrement: true
				});
				runs.createIndex('session', ['collection', 'band', 'session_number']);
				runs.createIndex('status', 'status');
				if (oldVersion === 3) db.deleteObjectStore('practice_runs');
			}
			if (oldVersion < 5) {
				// Ranked: satu record per tahap yang dimulai, game-nya disimpan di dalamnya.
				const challenges = db.createObjectStore('ranked_challenges', {
					keyPath: 'id',
					autoIncrement: true
				});
				challenges.createIndex('status', 'status');
				challenges.createIndex('stage', 'stage');
			}
			if (oldVersion < 6) {
				// Riwayat main bebas: satu record per partai yang selesai, beserta PGN-nya.
				const games = db.createObjectStore('maia_games', { keyPath: 'id', autoIncrement: true });
				games.createIndex('client_game_id', 'client_game_id', { unique: true });
			}
		},
		// Tab lain membuka versi skema yang lebih baru: lepaskan koneksi ini agar upgrade-nya tidak
		// tertahan. Tab ini perlu dimuat ulang untuk memakai skema baru.
		blocking(_current, _next, event) {
			(event.target as IDBDatabase).close();
		}
	});
}

/**
 * Minta browser tidak menghapus data situs ini saat ruang penyimpanan menipis. Browser boleh
 * menolak; penolakan tidak menghalangi pemakaian aplikasi.
 */
export async function requestPersistentStorage(): Promise<boolean> {
	try {
		if (await navigator.storage?.persisted?.()) return true;
		return (await navigator.storage?.persist?.()) ?? false;
	} catch {
		return false;
	}
}

let shared: Promise<PuzzleDatabase> | null = null;

/** Koneksi database bersama untuk aplikasi; hanya dipanggil di browser. */
export function puzzleDb(): Promise<PuzzleDatabase> {
	if (!shared) {
		shared = openPuzzleDb();
		shared.catch(() => {
			shared = null;
		});
		void requestPersistentStorage();
	}
	return shared;
}
