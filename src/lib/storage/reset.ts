// Reset semua data aplikasi di perangkat: progres di IndexedDB, berkas level dan model Maia di
// Cache API, dan kunci localStorage aplikasi (termasuk partai Maia yang sedang berjalan). Precache service worker (halaman, katalog, pool rush) tidak
// disentuh agar aplikasi tetap bisa dibuka offline, begitu juga runtime onnxruntime (`ort-wasm`)
// yang dikelola service worker. Sesudah reset, halaman perlu dimuat ulang:
// beberapa modul menyimpan salinan data di memori (koneksi database, berkas band yang sudah
// dimuat, status suara dan install).

import { BAND_CACHE_NAME } from '#lib/data/bands.ts';
import { MODEL_CACHE_NAME } from '#lib/maia/config.ts';
import type { PuzzleDatabase } from './db.ts';

/** Prefiks semua kunci localStorage aplikasi; kunci berprefiks ini ikut terhapus saat reset. */
export const STORAGE_PREFIX = 'chess-coach:';

/** Bagian data yang dihapus reset. */
export type ResetPart = 'progress' | 'downloads' | 'settings';

export interface ResetOptions {
	/** Database aplikasi; semua store-nya dikosongkan, skemanya tetap. */
	db: () => Promise<PuzzleDatabase>;
	/** Cache API perangkat; tanpa ini (mis. konteks tidak aman) tidak ada level atau model tersimpan. */
	caches?: Pick<CacheStorage, 'delete'>;
	/** localStorage perangkat, atau `null` bila tidak bisa diakses. */
	storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | null;
}

export interface ResetResult {
	/** Bagian yang gagal dihapus; kosong bila semua berhasil. */
	failed: ResetPart[];
}

/**
 * Hapus semua data aplikasi di perangkat. Tiap bagian dihapus walau bagian lain gagal, jadi
 * reset bisa diulang untuk bagian yang tersisa.
 */
export async function resetDeviceData(options: ResetOptions): Promise<ResetResult> {
	const failed: ResetPart[] = [];
	const attempt = async (part: ResetPart, run: () => Promise<void> | void) => {
		try {
			await run();
		} catch {
			failed.push(part);
		}
	};

	await attempt('progress', () => clearDatabase(options.db));
	await attempt('downloads', async () => {
		// Keduanya dicoba walau salah satu gagal; kegagalan mana pun menandai bagian ini gagal.
		const results = await Promise.allSettled([
			options.caches?.delete(BAND_CACHE_NAME),
			options.caches?.delete(MODEL_CACHE_NAME)
		]);
		const rejected = results.find((result) => result.status === 'rejected');
		if (rejected) throw rejected.reason;
	});
	await attempt('settings', () => {
		if (options.storage) clearStorage(options.storage);
	});
	return { failed };
}

/**
 * Kosongkan semua store dalam satu transaksi: semua terhapus atau tidak sama sekali. Database tidak
 * dihapus utuh karena koneksi bersama aplikasi masih terbuka dan akan menahan penghapusannya.
 */
async function clearDatabase(open: () => Promise<PuzzleDatabase>): Promise<void> {
	const db = await open();
	const names = Array.from(db.objectStoreNames);
	if (names.length === 0) return;
	const tx = db.transaction(names, 'readwrite');
	await Promise.all([...names.map((name) => tx.objectStore(name).clear()), tx.done]);
}

/** Hapus kunci berprefiks `STORAGE_PREFIX`; kunci lain di origin yang sama tidak disentuh. */
function clearStorage(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): void {
	// Kunci dikumpulkan dulu: menghapus sambil menelusuri menggeser indeks.
	const keys: string[] = [];
	for (let index = 0; index < storage.length; index++) {
		const key = storage.key(index);
		if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
	}
	for (const key of keys) storage.removeItem(key);
}
