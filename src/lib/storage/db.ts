// Database IndexedDB aplikasi. Semua data yang dicatat di perangkat ada di sini, dan tidak ada
// salinannya di tempat lain. Skema hanya boleh berubah lewat versi baru di `upgrade`: tambahkan
// cabang `oldVersion < N` baru, jangan ubah cabang lama, karena perangkat bisa melompati versi.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { PracticeRun } from '#lib/api/practice.ts';
import type { RushRun } from '#lib/api/puzzle-rush.ts';

export const DB_NAME = 'chess-puzzle';
export const DB_VERSION = 2;

/** Run latihan seperti tersimpan: `PracticeRun` tanpa `summary`, yang dihitung saat dibaca. */
export type StoredPracticeRun = Omit<PracticeRun, 'summary'>;

/** Run yang belum punya `id`; nilainya diberikan IndexedDB saat disimpan. */
export type NewPracticeRun = Omit<StoredPracticeRun, 'id'>;

/** Run Puzzle Rush yang sudah selesai, seperti tersimpan. */
export type StoredRushRun = RushRun;

/** Run Puzzle Rush yang belum punya `id`. */
export type NewRushRun = Omit<StoredRushRun, 'id'>;

export interface PuzzleDb extends DBSchema {
	practice_runs: {
		key: number;
		value: StoredPracticeRun;
		indexes: {
			/** `[provider, collection, session_number]`. */
			session: [string, string, number];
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
}

export type PuzzleDatabase = IDBPDatabase<PuzzleDb>;

/** `name` hanya diganti di test, agar tiap test memakai database sendiri. */
export function openPuzzleDb(name: string = DB_NAME): Promise<PuzzleDatabase> {
	return openDB<PuzzleDb>(name, DB_VERSION, {
		upgrade(db, oldVersion) {
			if (oldVersion < 1) {
				const runs = db.createObjectStore('practice_runs', { keyPath: 'id', autoIncrement: true });
				runs.createIndex('session', ['provider', 'collection', 'session_number']);
				runs.createIndex('status', 'status');
			}
			if (oldVersion < 2) {
				const runs = db.createObjectStore('rush_runs', { keyPath: 'id', autoIncrement: true });
				runs.createIndex('client_run_id', 'client_run_id', { unique: true });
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
