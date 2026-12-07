import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import type { RecordRushRunRequest, RushPuzzle } from '#lib/api/puzzle-rush.ts';
import { openPuzzleDb, type PuzzleDatabase } from '#lib/storage/db.ts';
import {
	createLocalRushApi,
	RushRunConflictError,
	RushRunNotFoundError,
	RushRunRejectedError
} from './local';
import type { RushPoolFile } from './pool';

const puzzles = (min: number, size: number): RushPuzzle[] =>
	Array.from({ length: size }, (_, i) => ({
		id: `l:${min + i}`,
		fen: 'fen',
		moves: ['a1a2'],
		rating: min + i
	}));

const POOL: RushPoolFile = {
	version: 1,
	source: 'lichess',
	name: 'Lichess',
	url: '',
	license: '',
	upstream_version: '',
	buckets: [{ min: 600, max: 699, puzzles: puzzles(600, 6) }],
	ladders: {
		blitz_3m: [{ bucket: 0, count: 3 }],
		blitz_5m: [{ bucket: 0, count: 3 }],
		survival: [{ bucket: 0, count: 3 }]
	}
};

let databases: PuzzleDatabase[] = [];
let counter = 0;

function setup() {
	const name = `rush-${++counter}`;
	let connection: Promise<PuzzleDatabase> | undefined;
	const db = () =>
		(connection ??= openPuzzleDb(name).then((opened) => {
			databases.push(opened);
			return opened;
		}));
	return createLocalRushApi({ db, loadPool: () => Promise.resolve(POOL) });
}

afterEach(() => {
	for (const db of databases) db.close();
	databases = [];
});

function run(id: string, overrides: Partial<RecordRushRunRequest> = {}): RecordRushRunRequest {
	return {
		client_run_id: id,
		mode: 'blitz_3m',
		seed: 5,
		started_at: '2026-12-05T09:00:00.000Z',
		ended_at: '2026-12-05T09:03:00.000Z',
		puzzles: [
			{ position: 1, puzzle_id: 'l:600', solved: true, duration_ms: 4000 },
			{ position: 2, puzzle_id: 'l:601', solved: false, duration_ms: 6000 },
			{ position: 3, puzzle_id: 'l:602', solved: true, duration_ms: 5000 }
		],
		...overrides
	};
}

describe('createLocalRushApi', () => {
	it('recordRun menghitung skor, strike, durasi, dan rating dari pool', async () => {
		const api = setup();
		const saved = await api.recordRun(run('a'));
		expect(saved).toMatchObject({
			client_run_id: 'a',
			mode: 'blitz_3m',
			score: 2,
			strikes: 1,
			duration_ms: 180000
		});
		expect(saved.puzzles.map((p) => p.rating)).toEqual([600, 601, 602]);
		await expect(api.getRun(saved.id)).resolves.toEqual(saved);
	});

	it('simpan ulang dengan isi sama mengembalikan run yang sama; isi berbeda bentrok', async () => {
		const api = setup();
		const first = await api.recordRun(run('a'));
		await expect(api.recordRun(run('a'))).resolves.toEqual(first);
		await expect(api.recordRun(run('a', { seed: 6 }))).rejects.toBeInstanceOf(RushRunConflictError);
		expect((await api.listRuns()).runs).toHaveLength(1);
	});

	it('menolak run yang tidak sah', async () => {
		const api = setup();
		const reject = (request: RecordRushRunRequest) =>
			expect(api.recordRun(request)).rejects.toBeInstanceOf(RushRunRejectedError);
		await reject(
			run('x', { puzzles: [{ position: 1, puzzle_id: 'l:999', solved: true, duration_ms: 1 }] })
		);
		await reject(
			run('x', { puzzles: [{ position: 2, puzzle_id: 'l:600', solved: true, duration_ms: 1 }] })
		);
		await reject(run('x', { ended_at: '2026-12-06T09:00:01.000Z' }));
		await reject(run('x', { ended_at: '2026-12-05T08:59:59.000Z' }));
		await reject(run('x', { puzzles: [] }));
		await reject(run(''));
		await reject(run('x', { seed: -1 }));
	});

	it('listRuns terbaru dulu dengan limit, dan skor terbaik per mode', async () => {
		const api = setup();
		const end = (minute: number) => `2026-12-05T09:${String(minute).padStart(2, '0')}:00.000Z`;
		const one = [{ position: 1, puzzle_id: 'l:600', solved: true, duration_ms: 1 }];
		await api.recordRun(run('a', { ended_at: end(3) }));
		await api.recordRun(run('b', { ended_at: end(5) }));
		await api.recordRun(run('c', { ended_at: end(4), puzzles: one }));
		await api.recordRun(run('d', { mode: 'survival', ended_at: end(1), puzzles: one }));
		const history = await api.listRuns(2);
		expect(history.runs.map((r) => r.client_run_id)).toEqual(['b', 'c']);
		expect(history.runs[0]).not.toHaveProperty('puzzles');
		// a dan b sama-sama skor 2; a lebih dulu berakhir.
		expect(history.best.blitz_3m?.client_run_id).toBe('a');
		expect(history.best.survival?.client_run_id).toBe('d');
		expect(history.best.blitz_5m).toBeNull();
	});

	it('getRun menolak id yang tidak ada', async () => {
		await expect(setup().getRun(99)).rejects.toBeInstanceOf(RushRunNotFoundError);
	});

	it('tangga baru menghindari puzzle dari run tersimpan', async () => {
		const api = setup();
		const ladder = await api.getLadder({ mode: 'blitz_3m', seed: 1 });
		expect(ladder).toMatchObject({ mode: 'blitz_3m', seed: 1 });
		expect(ladder.puzzles).toHaveLength(3);
		await api.recordRun(run('a'));
		const next = await api.getLadder({ mode: 'blitz_3m' });
		expect(next.puzzles.map((p) => p.id)).toEqual(['l:603', 'l:604', 'l:605']);
		expect(Number.isSafeInteger(next.seed)).toBe(true);
	});

	it('database versi 1 naik ke versi 2 tanpa kehilangan run latihan', async () => {
		const name = `rush-upgrade-${++counter}`;
		const old = await openDB(name, 1, {
			upgrade(db) {
				const runs = db.createObjectStore('practice_runs', { keyPath: 'id', autoIncrement: true });
				runs.createIndex('session', ['provider', 'collection', 'session_number']);
				runs.createIndex('status', 'status');
			}
		});
		await old.add('practice_runs', { status: 'completed' });
		old.close();
		const db = await openPuzzleDb(name);
		databases.push(db);
		expect(await db.count('practice_runs')).toBe(1);
		expect(await db.count('rush_runs')).toBe(0);
	});
});
