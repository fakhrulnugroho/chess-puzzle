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
	it('database baru memakai index sesi tanpa provider', async () => {
		const db = await open(`db-fresh-${++counter}`);
		expect(db.version).toBe(DB_VERSION);
		const tx = db.transaction('practice_runs');
		expect(tx.store.index('session').keyPath).toEqual(['collection', 'session_number']);
		await tx.done;
	});

	it('versi 2 naik ke versi 3: provider dibuang tanpa kehilangan run', async () => {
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
		const runs = await db.getAll('practice_runs');
		expect(runs).toHaveLength(3);
		expect(runs.some((run) => 'provider' in run)).toBe(false);
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { provider, ...rest } = first;
		expect(runs[0]).toEqual({ ...rest, id: 1 });

		const session = await db.getAllFromIndex('practice_runs', 'session', ['sicilian-defense', 1]);
		expect(session.map((run) => run.id)).toEqual([1, 2]);
		const running = await db.getFromIndex('practice_runs', 'status', 'running');
		expect(running).toMatchObject({ id: 3, collection: 'rook-endgame', session_number: 2 });
		expect(await db.count('rush_runs')).toBe(1);
	});
});
