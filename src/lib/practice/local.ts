// Run latihan yang disimpan di IndexedDB perangkat, pengganti `practice-runs` di server. Nama method
// dan bentuk hasilnya sama dengan klien api lama agar halaman tidak perlu tahu asal datanya; aturan
// run mengikuti `api/internal/repository/practice_run_repository.go`.

import type {
	AnswerPuzzleRequest,
	AnswerPuzzleResponse,
	PracticeHistory,
	PracticeRun,
	PracticeRunPuzzle,
	RunPuzzleContent
} from '#lib/api/practice.ts';
import type { PracticeSession, PracticeSessionRef, Puzzle } from '#lib/api/puzzle.ts';
import type { NewPracticeRun, PuzzleDatabase, StoredPracticeRun } from '#lib/storage/db.ts';
import {
	buildHistory,
	invalidResultReason,
	newestFirst,
	runCurrentPuzzles,
	sameResult,
	sessionStats,
	summarize,
	type SessionStats
} from './summary.ts';

/** Masih ada run yang berjalan; hanya boleh satu. */
export class RunActiveError extends Error {
	readonly activeRunId: number;

	constructor(activeRunId: number) {
		super(`Run latihan ${activeRunId} masih berjalan.`);
		this.activeRunId = activeRunId;
		this.name = 'RunActiveError';
	}
}

/** Run sudah `completed` atau `abandoned`, jadi tidak bisa diubah. */
export class RunNotRunningError extends Error {
	constructor(id: number) {
		super(`Run latihan ${id} tidak sedang berjalan.`);
		this.name = 'RunNotRunningError';
	}
}

/** Puzzle sudah punya hasil yang berbeda. */
export class ResultConflictError extends Error {
	constructor(id: number, position: number) {
		super(`Puzzle ${position} di run ${id} sudah punya hasil lain.`);
		this.name = 'ResultConflictError';
	}
}

/** Hasil jawaban tidak sah, mis. `first_try` true untuk puzzle yang dilewati. */
export class InvalidResultError extends Error {
	constructor(reason: string) {
		super(`Hasil puzzle tidak sah: ${reason}.`);
		this.name = 'InvalidResultError';
	}
}

/** Run atau posisi puzzle yang diminta tidak ada. */
export class RunNotFoundError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'RunNotFoundError';
	}
}

export interface LocalPracticeApiOptions {
	db: () => Promise<PuzzleDatabase>;
	/** Isi sesi saat ini; menolak dengan `DataNotFoundError` bila sesi tidak ada. */
	getSession: (ref: PracticeSessionRef) => Promise<PracticeSession>;
	now?: () => Date;
}

/** Salinan isi puzzle untuk run, tanpa field kosong. */
function contentOf(puzzle: Puzzle): RunPuzzleContent {
	const content: RunPuzzleContent = { fen: puzzle.fen, moves: puzzle.moves };
	if (puzzle.alternatives?.length) content.alternatives = puzzle.alternatives;
	if (puzzle.rating) content.rating = puzzle.rating;
	return content;
}

function withSummary(run: StoredPracticeRun): PracticeRun {
	return { ...run, summary: summarize(run.puzzles) };
}

export function createLocalPracticeApi(options: LocalPracticeApiOptions) {
	const now = () => (options.now?.() ?? new Date()).toISOString();

	async function readActive(): Promise<StoredPracticeRun | null> {
		const db = await options.db();
		return (await db.getFromIndex('practice_band_runs', 'status', 'running')) ?? null;
	}

	async function read(id: number): Promise<StoredPracticeRun> {
		const db = await options.db();
		const run = await db.get('practice_band_runs', id);
		if (!run) throw new RunNotFoundError(`Run latihan ${id} tidak ada.`);
		return run;
	}

	/** Ubah satu run dalam satu transaksi; `change` mengembalikan run baru atau `null` (tetap). */
	async function update(
		id: number,
		change: (run: StoredPracticeRun) => StoredPracticeRun | null
	): Promise<StoredPracticeRun> {
		const db = await options.db();
		const tx = db.transaction('practice_band_runs', 'readwrite');
		const run = await tx.store.get(id);
		if (!run) {
			tx.abort();
			await tx.done.catch(() => {});
			throw new RunNotFoundError(`Run latihan ${id} tidak ada.`);
		}
		let next: StoredPracticeRun | null;
		try {
			next = change(run);
		} catch (error) {
			tx.abort();
			await tx.done.catch(() => {});
			throw error;
		}
		if (next) await tx.store.put(next);
		await tx.done;
		return next ?? run;
	}

	return {
		/**
		 * Mulai run baru dari isi sesi saat ini; isi tiap puzzle ikut disalin ke run, jadi run bisa
		 * dilanjutkan tanpa berkas band. `RunActiveError` bila masih ada run berjalan; pemeriksaan
		 * dan penyimpanannya satu transaksi, jadi aman walau aplikasi terbuka di dua tab.
		 */
		start: async (ref: PracticeSessionRef): Promise<PracticeRun> => {
			const session = await options.getSession(ref);
			const fresh: NewPracticeRun = {
				collection: session.collection,
				band: session.band,
				session_number: session.number,
				status: 'running',
				started_at: now(),
				ended_at: null,
				puzzles: session.puzzles.map((puzzle, index) => ({
					position: index + 1,
					puzzle_id: puzzle.id,
					set: puzzle.set,
					status: 'pending',
					first_try: null,
					wrong_moves: 0,
					duration_ms: null,
					answered_at: null,
					content: contentOf(puzzle)
				}))
			};
			const db = await options.db();
			const tx = db.transaction('practice_band_runs', 'readwrite');
			const active = await tx.store.index('status').getKey('running');
			if (active !== undefined) {
				tx.abort();
				await tx.done.catch(() => {});
				throw new RunActiveError(active);
			}
			// `id` diisi autoIncrement; tipe store menuntutnya, jadi dikosongkan lewat cast.
			const id = await tx.store.add(fresh as StoredPracticeRun);
			await tx.done;
			return withSummary({ ...fresh, id });
		},

		/** Run yang sedang berjalan, atau `null`. */
		getActive: async (): Promise<PracticeRun | null> => {
			const run = await readActive();
			return run ? withSummary(run) : null;
		},

		get: async (id: number): Promise<PracticeRun> => withSummary(await read(id)),

		/**
		 * Catat hasil puzzle di `position`. Hasil yang sama untuk puzzle yang sudah dijawab tidak
		 * mengubah apa pun; hasil berbeda ditolak. Run selesai begitu tidak ada puzzle `pending`.
		 */
		answer: async (
			id: number,
			position: number,
			result: AnswerPuzzleRequest
		): Promise<AnswerPuzzleResponse> => {
			const reason = invalidResultReason(result);
			if (reason) throw new InvalidResultError(reason);
			const at = now();
			const run = await update(id, (run) => {
				if (run.status !== 'running') throw new RunNotRunningError(id);
				const puzzle = run.puzzles.find((item) => item.position === position);
				if (!puzzle) throw new RunNotFoundError(`Puzzle ${position} tidak ada di run ${id}.`);
				if (puzzle.status !== 'pending') {
					if (!sameResult(puzzle, result)) throw new ResultConflictError(id, position);
					return null;
				}
				const puzzles = run.puzzles.map((item): PracticeRunPuzzle =>
					item.position === position ? { ...item, ...result, answered_at: at } : item
				);
				const done = puzzles.every((item) => item.status !== 'pending');
				return {
					...run,
					puzzles,
					status: done ? 'completed' : run.status,
					ended_at: done ? at : run.ended_at
				};
			});
			const puzzle = run.puzzles.find((item) => item.position === position);
			return {
				// `update` sudah memastikan posisinya ada.
				puzzle: puzzle!,
				run: { id: run.id, status: run.status, ended_at: run.ended_at },
				summary: summarize(run.puzzles)
			};
		},

		/**
		 * Hentikan run yang berjalan. Run yang sudah ditinggalkan tidak berubah; run yang sudah
		 * selesai menolak dengan `RunNotRunningError`.
		 */
		abandon: async (id: number): Promise<PracticeRun> => {
			const at = now();
			const run = await update(id, (run) => {
				if (run.status === 'completed') throw new RunNotRunningError(id);
				if (run.status === 'abandoned') return null;
				return { ...run, status: 'abandoned', ended_at: at };
			});
			return withSummary(run);
		},

		/**
		 * Matriks hasil per puzzle per run beserta trend. Bila isi sesi tidak bisa dimuat (berkas
		 * band tidak ada di perangkat saat offline, atau sesinya tidak ada lagi) tetapi sesi itu punya
		 * run, daftar puzzle diambil dari run terbaru. Tanpa run, galat pemuatan sesi diteruskan.
		 */
		getHistory: async (ref: PracticeSessionRef): Promise<PracticeHistory> => {
			const db = await options.db();
			const runs = newestFirst(
				await db.getAllFromIndex('practice_band_runs', 'session', [
					ref.collection,
					ref.band,
					ref.number
				])
			);
			let session: PracticeSession;
			try {
				session = await options.getSession(ref);
			} catch (error) {
				if (runs.length === 0) throw error;
				return buildHistory(ref, runCurrentPuzzles(runs[0]), runs, 'run');
			}
			const current = session.puzzles.map((puzzle) => ({ id: puzzle.id, set: puzzle.set }));
			return buildHistory(ref, current, runs);
		},

		/** Status latihan semua sesi untuk katalog. */
		getStats: async (): Promise<SessionStats> => {
			const db = await options.db();
			return sessionStats(await db.getAll('practice_band_runs'));
		}
	};
}

export type LocalPracticeApi = ReturnType<typeof createLocalPracticeApi>;
