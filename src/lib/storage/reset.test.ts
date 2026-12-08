import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { BAND_CACHE_NAME } from '#lib/data/bands.ts';
import { MODEL_CACHE_NAME } from '#lib/maia/config.ts';
import {
	openPuzzleDb,
	type NewPracticeRun,
	type NewRankedChallenge,
	type NewRushRun,
	type PuzzleDatabase
} from './db.ts';
import { resetDeviceData, STORAGE_PREFIX } from './reset.ts';

let counter = 0;
const databases: PuzzleDatabase[] = [];

afterEach(() => {
	for (const db of databases.splice(0)) db.close();
});

/** Database berisi satu run latihan dan satu run rush. */
async function filledDb() {
	const db = await openPuzzleDb(`reset-${++counter}`);
	databases.push(db);
	await db.add('practice_band_runs', {
		collection: 'mate-in-1',
		band: 1200,
		session_number: 1,
		status: 'completed',
		puzzles: []
	} as unknown as NewPracticeRun as never);
	await db.add('rush_runs', {
		client_run_id: 'run-1',
		mode: 'three-minutes',
		puzzles: []
	} as unknown as NewRushRun as never);
	await db.add('ranked_challenges', {
		stage: 'pawn',
		status: 'active',
		games: []
	} as unknown as NewRankedChallenge as never);
	return db;
}

/** localStorage tiruan yang cukup untuk reset. */
class MemoryStorage {
	readonly items = new Map<string, string>();
	constructor(entries: Record<string, string> = {}) {
		for (const [key, value] of Object.entries(entries)) this.items.set(key, value);
	}
	get length() {
		return this.items.size;
	}
	key(index: number) {
		return [...this.items.keys()][index] ?? null;
	}
	removeItem(key: string) {
		this.items.delete(key);
	}
}

/** Cache API tiruan: hanya mencatat nama cache yang ada. */
class MemoryCaches {
	readonly names: Set<string>;
	constructor(names: string[]) {
		this.names = new Set(names);
	}
	delete(name: string) {
		return Promise.resolve(this.names.delete(name));
	}
}

describe('resetDeviceData', () => {
	it('mengosongkan semua store dan skemanya tetap bisa dipakai', async () => {
		const db = await filledDb();
		const result = await resetDeviceData({ db: () => Promise.resolve(db), storage: null });

		expect(result.failed).toEqual([]);
		expect(await db.count('practice_band_runs')).toBe(0);
		expect(await db.count('rush_runs')).toBe(0);
		expect(await db.count('ranked_challenges')).toBe(0);
		expect(db.objectStoreNames.contains('practice_band_runs')).toBe(true);
		await db.add('rush_runs', {
			client_run_id: 'run-2',
			mode: 'three-minutes',
			puzzles: []
		} as unknown as NewRushRun as never);
		expect(await db.count('rush_runs')).toBe(1);
	});

	it('menghapus cache level dan model Maia saja, cache lain tetap', async () => {
		const db = await filledDb();
		const caches = new MemoryCaches([
			BAND_CACHE_NAME,
			MODEL_CACHE_NAME,
			'ort-wasm',
			'workbox-precache-v2'
		]);
		const result = await resetDeviceData({ db: () => Promise.resolve(db), caches, storage: null });

		expect(result.failed).toEqual([]);
		expect([...caches.names]).toEqual(['ort-wasm', 'workbox-precache-v2']);
	});

	it('menghapus semua kunci aplikasi, kunci lain di origin yang sama tetap', async () => {
		const db = await filledDb();
		const storage = new MemoryStorage({
			[`${STORAGE_PREFIX}band`]: '1200',
			[`${STORAGE_PREFIX}puzzle-rush-run`]: '{}',
			[`${STORAGE_PREFIX}sound`]: '0',
			[`${STORAGE_PREFIX}maia-game`]: '{}',
			'lain:kunci': 'x'
		});
		const result = await resetDeviceData({ db: () => Promise.resolve(db), storage });

		expect(result.failed).toEqual([]);
		expect([...storage.items.keys()]).toEqual(['lain:kunci']);
	});

	it('tanpa Cache API dan localStorage tetap berhasil', async () => {
		const db = await filledDb();
		const result = await resetDeviceData({ db: () => Promise.resolve(db), storage: null });
		expect(result.failed).toEqual([]);
	});

	it('bagian yang gagal dilaporkan dan bagian lain tetap dihapus', async () => {
		const storage = new MemoryStorage({ [`${STORAGE_PREFIX}band`]: '1200' });
		const caches = {
			delete: () => Promise.reject(new Error('ditolak'))
		};
		const result = await resetDeviceData({
			db: () => Promise.reject(new Error('tidak bisa dibuka')),
			caches,
			storage
		});

		expect(result.failed).toEqual(['progress', 'downloads']);
		expect(storage.items.size).toBe(0);
	});

	it('cache model Maia tetap dihapus walau cache level gagal', async () => {
		const db = await filledDb();
		const deleted: string[] = [];
		const caches = {
			delete: (name: string) => {
				if (name === BAND_CACHE_NAME) return Promise.reject(new Error('ditolak'));
				deleted.push(name);
				return Promise.resolve(true);
			}
		};
		const result = await resetDeviceData({ db: () => Promise.resolve(db), caches, storage: null });

		expect(result.failed).toEqual(['downloads']);
		expect(deleted).toEqual([MODEL_CACHE_NAME]);
	});
});
