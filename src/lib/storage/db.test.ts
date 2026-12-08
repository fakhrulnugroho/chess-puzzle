import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import { DB_VERSION, openPuzzleDb, type PuzzleDatabase } from './db.ts';

let counter = 0;
const databases: PuzzleDatabase[] = [];

afterEach(() => {
	for (const db of databases.splice(0)) db.close();
});

async function open(name: string) {
	const db = await openPuzzleDb(name);
	databases.push(db);
	return db;
}

/** Run seperti yang ditulis versi 2, saat sesi masih dikenali lewat provider. */
const legacyRun = (collection: string, session_number: number, status = 'completed') => ({
	provider: 'lichess',
	collection,
	session_number,
	status,
	started_at: '2026-01-01T00:00:00.000Z',
	ended_at: status === 'running' ? null : '2026-01-01T00:10:00.000Z',
	puzzles: [
		{
			position: 1,
			puzzle_id: 'lichess:abc',
			set: 'as-white',
			status: 'solved',
			first_try: true,
			wrong_moves: 0,
			duration_ms: 1000,
			answered_at: '2026-01-01T00:01:00.000Z'
		}
	]
});

describe('openPuzzleDb', () => {
	it('database baru menyimpan run di store band dengan index sesi berband', async () => {
		const db = await open(`db-fresh-${++counter}`);
		expect(db.version).toBe(DB_VERSION);
		const tx = db.transaction('practice_band_runs');
		expect(tx.store.index('session').keyPath).toEqual(['collection', 'band', 'session_number']);
		expect(tx.store.index('status').keyPath).toBe('status');
		await tx.done;
	});

	it('versi 2 naik ke versi 4: cabang versi 3 tetap selesai, run lama tidak dipakai lagi', async () => {
		const name = `db-v2-${++counter}`;
		const old = await openDB(name, 2, {
			upgrade(db) {
				const runs = db.createObjectStore('practice_runs', { keyPath: 'id', autoIncrement: true });
				runs.createIndex('session', ['provider', 'collection', 'session_number']);
				runs.createIndex('status', 'status');
				const rush = db.createObjectStore('rush_runs', { keyPath: 'id', autoIncrement: true });
				rush.createIndex('client_run_id', 'client_run_id', { unique: true });
			}
		});
		const first = legacyRun('sicilian-defense', 1);
		await old.add('practice_runs', first);
		await old.add('practice_runs', legacyRun('sicilian-defense', 1));
		await old.add('practice_runs', legacyRun('rook-endgame', 2, 'running'));
		await old.add('rush_runs', { client_run_id: 'x', mode: 'blitz_3m' });
		old.close();

		const db = await open(name);
		expect(db.version).toBe(DB_VERSION);
		// Store lama dibiarkan karena cabang versi 3 masih menelusurinya di upgrade yang sama.
		const legacy = await db.getAll('practice_runs');
		expect(legacy).toHaveLength(3);
		expect(legacy.some((run) => 'provider' in run)).toBe(false);
		expect(await db.count('practice_band_runs')).toBe(0);
		expect(await db.getFromIndex('practice_band_runs', 'status', 'running')).toBeUndefined();
		expect(await db.count('rush_runs')).toBe(1);
	});

	it('versi 3 naik ke versi 4: run lama dibuang, run rush tetap', async () => {
		const name = `db-v3-${++counter}`;
		const old = await openDB(name, 3, {
			upgrade(db) {
				const runs = db.createObjectStore('practice_runs', { keyPath: 'id', autoIncrement: true });
				runs.createIndex('session', ['collection', 'session_number']);
				runs.createIndex('status', 'status');
				const rush = db.createObjectStore('rush_runs', { keyPath: 'id', autoIncrement: true });
				rush.createIndex('client_run_id', 'client_run_id', { unique: true });
			}
		});
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { provider, ...run } = legacyRun('sicilian-defense', 1, 'running');
		await old.add('practice_runs', run);
		await old.add('rush_runs', { client_run_id: 'x', mode: 'blitz_3m' });
		old.close();

		const db = await open(name);
		expect([...db.objectStoreNames]).toEqual([
			'maia_games',
			'practice_band_runs',
			'ranked_challenges',
			'rush_runs'
		]);
		expect(await db.count('practice_band_runs')).toBe(0);
		expect(await db.count('rush_runs')).toBe(1);
	});

	it('versi 4 naik ke versi 5: store Ranked ditambahkan, run latihan dan rush tetap', async () => {
		const name = `db-v4-${++counter}`;
		const old = await openDB(name, 4, {
			upgrade(db) {
				const runs = db.createObjectStore('practice_band_runs', {
					keyPath: 'id',
					autoIncrement: true
				});
				runs.createIndex('session', ['collection', 'band', 'session_number']);
				runs.createIndex('status', 'status');
				const rush = db.createObjectStore('rush_runs', { keyPath: 'id', autoIncrement: true });
				rush.createIndex('client_run_id', 'client_run_id', { unique: true });
			}
		});
		await old.add('practice_band_runs', { collection: 'mate-in-1', band: 800, status: 'running' });
		await old.add('rush_runs', { client_run_id: 'x', mode: 'blitz_3m' });
		old.close();

		const db = await open(name);
		expect(db.version).toBe(DB_VERSION);
		expect(await db.count('practice_band_runs')).toBe(1);
		expect(await db.count('rush_runs')).toBe(1);
		const tx = db.transaction('ranked_challenges');
		expect(tx.store.keyPath).toBe('id');
		expect(tx.store.autoIncrement).toBe(true);
		expect(tx.store.index('status').keyPath).toBe('status');
		expect(tx.store.index('stage').keyPath).toBe('stage');
		await tx.done;
	});

	it('versi 5 naik ke versi 6: store main bebas ditambahkan, tahap Ranked tetap', async () => {
		const name = `db-v5-${++counter}`;
		const old = await openDB(name, 5, {
			upgrade(db) {
				const challenges = db.createObjectStore('ranked_challenges', {
					keyPath: 'id',
					autoIncrement: true
				});
				challenges.createIndex('status', 'status');
				challenges.createIndex('stage', 'stage');
			}
		});
		await old.add('ranked_challenges', { stage: 'pawn', status: 'active', games: [] });
		old.close();

		const db = await open(name);
		expect(db.version).toBe(6);
		expect(await db.count('ranked_challenges')).toBe(1);
		const tx = db.transaction('maia_games');
		expect(tx.store.keyPath).toBe('id');
		expect(tx.store.autoIncrement).toBe(true);
		expect(tx.store.index('client_game_id').keyPath).toBe('client_game_id');
		expect(tx.store.index('client_game_id').unique).toBe(true);
		await tx.done;
	});
});
