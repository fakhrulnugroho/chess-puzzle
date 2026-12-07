import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { AnswerPuzzleRequest } from '#lib/api/practice.ts';
import type { PracticeSession, PracticeSessionRef } from '#lib/api/puzzle.ts';
import { DataNotFoundError } from '#lib/puzzle/local.ts';
import { openPuzzleDb, type PuzzleDatabase } from '#lib/storage/db.ts';
import {
	createLocalPracticeApi,
	InvalidResultError,
	ResultConflictError,
	RunActiveError,
	RunNotFoundError,
	RunNotRunningError
} from './local.ts';

const REF: PracticeSessionRef = { collection: 'c', band: 1200, number: 1 };
const OTHER: PracticeSessionRef = { ...REF, number: 2 };
/** Sesi bernomor sama di band lain: sesi yang berbeda. */
const OTHER_BAND: PracticeSessionRef = { ...REF, band: 1400 };

const PUZZLE = { fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: ['a1a2'] };
const ALTERNATIVE = { ply: 0, moves: ['a1a3'] };

/** Isi sesi yang bisa diganti di tengah test, mis. setelah dataset dibangun ulang. */
let sessions: Record<number, string[]> = {};
/** Galat pemuatan sesi, mis. berkas band tidak bisa diunduh saat offline. */
let sessionFailure: Error | null = null;

function getSession(ref: PracticeSessionRef): Promise<PracticeSession> {
	if (sessionFailure) return Promise.reject(sessionFailure);
	const ids = ref.collection === 'c' ? sessions[ref.number] : undefined;
	if (!ids) return Promise.reject(new DataNotFoundError('tidak ada'));
	return Promise.resolve({
		collection: ref.collection,
		band: ref.band,
		number: ref.number,
		session_count: 2,
		puzzles: ids.map((id) =>
			id === 'p:b'
				? { ...PUZZLE, id, set: 's', rating: 1250, alternatives: [ALTERNATIVE] }
				: { ...PUZZLE, id, set: 's' }
		)
	});
}

const SOLVED: AnswerPuzzleRequest = {
	status: 'solved',
	first_try: true,
	wrong_moves: 0,
	duration_ms: 1500
};
const SKIPPED: AnswerPuzzleRequest = {
	status: 'skipped',
	first_try: false,
	wrong_moves: 0,
	duration_ms: null
};

let databases: PuzzleDatabase[] = [];
let counter = 0;

function setup() {
	sessions = { 1: ['p:a', 'p:b'], 2: ['p:c'] };
	sessionFailure = null;
	const name = `test-${++counter}`;
	let minute = 0;
	let connection: Promise<PuzzleDatabase> | undefined;
	const db = () =>
		(connection ??= openPuzzleDb(name).then((opened) => {
			databases.push(opened);
			return opened;
		}));
	const api = createLocalPracticeApi({
		db,
		getSession,
		now: () => new Date(Date.UTC(2026, 0, 1, 0, minute++))
	});
	return { api, name };
}

afterEach(() => {
	for (const db of databases) db.close();
	databases = [];
});

describe('createLocalPracticeApi', () => {
	it('start menyalin puzzle sesi ke run berjalan', async () => {
		const { api } = setup();
		const run = await api.start(REF);
		expect(run).toMatchObject({
			collection: 'c',
			band: 1200,
			session_number: 1,
			status: 'running',
			started_at: '2026-01-01T00:00:00.000Z',
			ended_at: null,
			summary: { total: 2, pending: 2 }
		});
		expect(run.puzzles).toEqual([
			{
				position: 1,
				puzzle_id: 'p:a',
				set: 's',
				status: 'pending',
				first_try: null,
				wrong_moves: 0,
				duration_ms: null,
				answered_at: null,
				content: PUZZLE
			},
			expect.objectContaining({
				position: 2,
				puzzle_id: 'p:b',
				content: { ...PUZZLE, rating: 1250, alternatives: [ALTERNATIVE] }
			})
		]);
		await expect(api.getActive()).resolves.toEqual(run);
		await expect(api.get(run.id)).resolves.toEqual(run);
	});

	it('start menolak sesi yang tidak ada dan run kedua', async () => {
		const { api } = setup();
		await expect(api.start({ ...REF, number: 9 })).rejects.toBeInstanceOf(DataNotFoundError);
		const first = await api.start(REF);
		const error = await api.start(OTHER).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(RunActiveError);
		expect((error as RunActiveError).activeRunId).toBe(first.id);
	});

	it('dua start bersamaan hanya menghasilkan satu run', async () => {
		const { api } = setup();
		const results = await Promise.allSettled([api.start(REF), api.start(OTHER)]);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
	});

	it('answer mencatat hasil dan menyelesaikan run saat tidak ada yang pending', async () => {
		const { api } = setup();
		const { id } = await api.start(REF);
		const first = await api.answer(id, 1, SOLVED);
		expect(first.puzzle).toMatchObject({
			position: 1,
			status: 'solved',
			first_try: true,
			duration_ms: 1500,
			answered_at: '2026-01-01T00:01:00.000Z'
		});
		expect(first.run).toEqual({ id, status: 'running', ended_at: null });
		expect(first.summary).toMatchObject({ solved: 1, pending: 1 });

		const last = await api.answer(id, 2, SKIPPED);
		expect(last.run).toEqual({ id, status: 'completed', ended_at: '2026-01-01T00:02:00.000Z' });
		expect(last.summary).toMatchObject({ pending: 0, skipped: 1, to_review: [2] });
		await expect(api.getActive()).resolves.toBeNull();
	});

	it('answer: hasil sama tidak mengubah apa pun, hasil beda ditolak', async () => {
		const { api } = setup();
		const { id } = await api.start(REF);
		const saved = await api.answer(id, 1, SOLVED);
		const again = await api.answer(id, 1, SOLVED);
		expect(again.puzzle).toEqual(saved.puzzle);
		await expect(api.answer(id, 1, { ...SOLVED, duration_ms: 99 })).rejects.toBeInstanceOf(
			ResultConflictError
		);
	});

	it('answer menolak hasil tidak sah, posisi atau run yang tidak ada, dan run selesai', async () => {
		const { api } = setup();
		const { id } = await api.start(REF);
		await expect(api.answer(id, 1, { ...SKIPPED, first_try: true })).rejects.toBeInstanceOf(
			InvalidResultError
		);
		await expect(api.answer(id, 5, SOLVED)).rejects.toBeInstanceOf(RunNotFoundError);
		await expect(api.answer(id + 100, 1, SOLVED)).rejects.toBeInstanceOf(RunNotFoundError);
		await api.abandon(id);
		await expect(api.answer(id, 1, SOLVED)).rejects.toBeInstanceOf(RunNotRunningError);
		// Penolakan tidak meninggalkan perubahan.
		await expect(api.get(id)).resolves.toMatchObject({ summary: { pending: 2 } });
	});

	it('abandon: run berjalan berhenti, ulang tidak berubah, run selesai ditolak', async () => {
		const { api } = setup();
		const { id } = await api.start(REF);
		const abandoned = await api.abandon(id);
		expect(abandoned).toMatchObject({ status: 'abandoned', ended_at: '2026-01-01T00:01:00.000Z' });
		await expect(api.abandon(id)).resolves.toEqual(abandoned);
		await expect(api.getActive()).resolves.toBeNull();

		const next = await api.start(OTHER);
		await api.answer(next.id, 1, SOLVED);
		await expect(api.abandon(next.id)).rejects.toBeInstanceOf(RunNotRunningError);
	});

	it('getHistory: run sesi terbaru dulu, isi sesi yang berubah ditandai', async () => {
		const { api } = setup();
		const old = await api.start(REF);
		await api.answer(old.id, 1, SOLVED);
		await api.answer(old.id, 2, SOLVED);
		// Dataset dibangun ulang: sesi 1 kini berisi puzzle lain.
		sessions[1] = ['p:a', 'p:z'];
		const fresh = await api.start(REF);
		await api.answer(fresh.id, 1, SKIPPED);
		await api.answer(fresh.id, 2, SOLVED);
		const elsewhere = await api.start(OTHER_BAND);
		await api.answer(elsewhere.id, 1, SOLVED);
		await api.answer(elsewhere.id, 2, SOLVED);
		await api.start(OTHER);

		const history = await api.getHistory(REF);
		expect(history).toMatchObject({ collection: 'c', band: 1200, session_number: 1 });
		expect(history.runs.map((run) => [run.id, run.hash_matches_current])).toEqual([
			[fresh.id, true],
			[old.id, false]
		]);
		expect(history.puzzles.map((p) => p.puzzle_id)).toEqual(['p:a', 'p:z']);
		expect(history.puzzles[1].results).toEqual([
			expect.objectContaining({ status: 'solved' }),
			null
		]);
		expect(history.trend.map((point) => point.run_id)).toEqual([fresh.id]);
		expect(history.current_from).toBe('session');
		await expect(api.getHistory({ ...REF, number: 9 })).rejects.toBeInstanceOf(DataNotFoundError);
	});

	it('getHistory memakai run terbaru bila isi sesi tidak bisa dimuat', async () => {
		const { api } = setup();
		const old = await api.start(REF);
		await api.abandon(old.id);
		sessions[1] = ['p:b', 'p:z', 'p:a'];
		const fresh = await api.start(REF);
		await api.answer(fresh.id, 1, SOLVED);

		// Berkas band tidak bisa diunduh (offline).
		sessionFailure = new TypeError('Failed to fetch');
		const offline = await api.getHistory(REF);
		expect(offline.current_from).toBe('run');
		expect(offline.puzzles.map((p) => p.puzzle_id)).toEqual(['p:b', 'p:z', 'p:a']);
		expect(offline.runs.map((run) => [run.id, run.hash_matches_current])).toEqual([
			[fresh.id, true],
			[old.id, false]
		]);
		expect(offline.puzzles[0].results[0]).toMatchObject({ status: 'solved' });

		// Sesi tidak ada lagi di dataset, tetapi run-nya masih ada.
		sessionFailure = null;
		sessions = {};
		await expect(api.getHistory(REF)).resolves.toMatchObject({ current_from: 'run' });
	});

	it('getHistory tanpa run meneruskan galat pemuatan sesi', async () => {
		const { api } = setup();
		const failure = new TypeError('Failed to fetch');
		sessionFailure = failure;
		await expect(api.getHistory(REF)).rejects.toBe(failure);
	});

	it('getStats dan data tetap ada setelah database dibuka ulang', async () => {
		const { api, name } = setup();
		const done = await api.start(REF);
		await api.answer(done.id, 1, SOLVED);
		await api.answer(done.id, 2, SOLVED);
		const running = await api.start(OTHER);

		const connection = await openPuzzleDb(name);
		databases.push(connection);
		const reopened = createLocalPracticeApi({ db: () => Promise.resolve(connection), getSession });
		const stats = await reopened.getStats();
		expect([...stats.completed]).toEqual([['c/1200/1', 1]]);
		expect(stats.activeRun).toEqual({ id: running.id, collection: 'c', band: 1200, number: 2 });
	});
});
