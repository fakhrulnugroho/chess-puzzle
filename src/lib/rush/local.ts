// Puzzle Rush di perangkat, pengganti `/puzzle-rush/*` di server: tangga dari pool statis
// (`rush.json`) dan run selesai di IndexedDB. Nama method dan bentuk hasilnya sama dengan klien api
// lama; aturannya mengikuti api/internal/service/puzzle_rush_service.go dan validasi di
// puzzle_rush_controller.go.

import {
	RUSH_MODE_IDS,
	isRushMode,
	type RecordRushRunRequest,
	type RushHistory,
	type RushLadder,
	type RushLadderRequest,
	type RushMode,
	type RushRun,
	type RushRunSummary
} from '#lib/api/puzzle-rush.ts';
import type { NewRushRun, PuzzleDatabase, StoredRushRun } from '#lib/storage/db.ts';
import { buildLadder, MAX_RUSH_SEED, newSeed } from './ladder.ts';
import type { RushPoolFile } from './pool.ts';

/** Batas yang sama dengan server. */
export const MAX_CLIENT_RUN_ID_LENGTH = 64;
export const MAX_RUSH_RUN_PUZZLES = 500;
export const MAX_RUSH_DURATION_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_HISTORY_LIMIT = 20;

/** Run tidak akan pernah bisa disimpan: isinya tidak sah atau bentrok dengan run tersimpan. */
export class RushRunRejectedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'RushRunRejectedError';
	}
}

/** `client_run_id` sudah tersimpan dengan isi berbeda. */
export class RushRunConflictError extends RushRunRejectedError {
	constructor(clientRunId: string) {
		super(`Run ${clientRunId} sudah tersimpan dengan isi berbeda.`);
		this.name = 'RushRunConflictError';
	}
}

export class RushRunNotFoundError extends Error {
	constructor(id: number) {
		super(`Run Puzzle Rush ${id} tidak ada.`);
		this.name = 'RushRunNotFoundError';
	}
}

/** Masalah bentuk run seperti validasi controller server, atau `null` bila sah. */
export function rushRunProblem(request: RecordRushRunRequest): string | null {
	const started = Date.parse(request.started_at);
	const ended = Date.parse(request.ended_at);
	if (
		typeof request.client_run_id !== 'string' ||
		request.client_run_id.length < 1 ||
		request.client_run_id.length > MAX_CLIENT_RUN_ID_LENGTH
	) {
		return `client_run_id harus 1 sampai ${MAX_CLIENT_RUN_ID_LENGTH} karakter`;
	}
	if (!isRushMode(request.mode)) return `mode harus salah satu dari ${RUSH_MODE_IDS.join(', ')}`;
	if (!Number.isSafeInteger(request.seed) || request.seed < 0) {
		return 'seed harus bilangan bulat tidak negatif';
	}
	if (Number.isNaN(started) || Number.isNaN(ended))
		return 'started_at dan ended_at harus waktu ISO';
	if (ended < started) return 'ended_at tidak boleh sebelum started_at';
	if (ended - started > MAX_RUSH_DURATION_MS) return 'run paling lama 24 jam';
	if (!Array.isArray(request.puzzles) || request.puzzles.length === 0) return 'puzzles kosong';
	if (request.puzzles.length > MAX_RUSH_RUN_PUZZLES) {
		return `puzzles paling banyak ${MAX_RUSH_RUN_PUZZLES}`;
	}
	for (const [index, puzzle] of request.puzzles.entries()) {
		const at = `puzzles[${index}]`;
		if (puzzle.position !== index + 1) return `${at}.position harus ${index + 1}`;
		if (!puzzle.puzzle_id) return `${at}.puzzle_id kosong`;
		if (typeof puzzle.solved !== 'boolean') return `${at}.solved harus boolean`;
		if (
			!Number.isInteger(puzzle.duration_ms) ||
			puzzle.duration_ms < 0 ||
			puzzle.duration_ms > MAX_RUSH_DURATION_MS
		) {
			return `${at}.duration_ms harus 0 sampai ${MAX_RUSH_DURATION_MS}`;
		}
	}
	return null;
}

/** Run tersimpan memuat isi yang sama dengan `request` (kiriman ulang yang aman). */
function sameRun(stored: StoredRushRun, request: RecordRushRunRequest): boolean {
	return (
		stored.mode === request.mode &&
		stored.seed === request.seed &&
		Date.parse(stored.started_at) === Date.parse(request.started_at) &&
		Date.parse(stored.ended_at) === Date.parse(request.ended_at) &&
		stored.puzzles.length === request.puzzles.length &&
		stored.puzzles.every((puzzle, index) => {
			const other = request.puzzles[index];
			return (
				puzzle.position === other.position &&
				puzzle.puzzle_id === other.puzzle_id &&
				puzzle.solved === other.solved &&
				puzzle.duration_ms === other.duration_ms
			);
		})
	);
}

function summaryOf(run: StoredRushRun): RushRunSummary {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const { puzzles, ...summary } = run;
	return summary;
}

/** Terbaru dulu: `ended_at` turun, lalu `id` turun. */
function newestFirst(a: StoredRushRun, b: StoredRushRun): number {
	const diff = Date.parse(b.ended_at) - Date.parse(a.ended_at);
	return diff !== 0 ? diff : b.id - a.id;
}

/** Skor tertinggi per mode; seri dimenangkan run yang lebih dulu berakhir, lalu `id` terkecil. */
export function bestByMode(runs: readonly StoredRushRun[]): RushHistory['best'] {
	const best = Object.fromEntries(RUSH_MODE_IDS.map((mode) => [mode, null])) as Record<
		RushMode,
		RushRunSummary | null
	>;
	for (const run of runs) {
		const current = best[run.mode];
		const better =
			!current ||
			run.score > current.score ||
			(run.score === current.score &&
				(Date.parse(run.ended_at) < Date.parse(current.ended_at) ||
					(run.ended_at === current.ended_at && run.id < current.id)));
		if (better) best[run.mode] = summaryOf(run);
	}
	return best;
}

/** Id puzzle yang pernah muncul di run tersimpan → `ended_at` run terakhir yang memuatnya. */
export function triedPuzzles(runs: readonly StoredRushRun[]): Map<string, string> {
	const tried = new Map<string, string>();
	for (const run of runs) {
		for (const puzzle of run.puzzles) {
			const last = tried.get(puzzle.puzzle_id);
			if (!last || Date.parse(run.ended_at) > Date.parse(last)) {
				tried.set(puzzle.puzzle_id, run.ended_at);
			}
		}
	}
	return tried;
}

export interface LocalRushApiOptions {
	db: () => Promise<PuzzleDatabase>;
	loadPool: () => Promise<RushPoolFile>;
	/** Sumber seed baru; bawaan `crypto`. */
	random?: Pick<Crypto, 'getRandomValues'>;
}

export function createLocalRushApi(options: LocalRushApiOptions) {
	const allRuns = async () => (await options.db()).getAll('rush_runs');

	return {
		/** Tangga untuk run baru; tidak ada yang disimpan. */
		getLadder: async (request: RushLadderRequest): Promise<RushLadder> => {
			if (!isRushMode(request.mode)) {
				throw new RushRunRejectedError(`Mode ${String(request.mode)} tidak dikenal.`);
			}
			const seed = request.seed ?? newSeed(options.random ?? crypto);
			if (!Number.isSafeInteger(seed) || seed < 0 || seed > MAX_RUSH_SEED) {
				throw new RushRunRejectedError('Seed tidak sah.');
			}
			const [pool, runs] = await Promise.all([options.loadPool(), allRuns()]);
			return {
				mode: request.mode,
				seed,
				puzzles: buildLadder(pool, request.mode, triedPuzzles(runs), seed)
			};
		},

		/**
		 * Simpan run yang sudah selesai. Kiriman ulang dengan `client_run_id` dan isi yang sama
		 * mengembalikan run tersimpan; isi berbeda menolak dengan `RushRunConflictError`.
		 */
		recordRun: async (request: RecordRushRunRequest): Promise<RushRun> => {
			const problem = rushRunProblem(request);
			if (problem) throw new RushRunRejectedError(`Run tidak sah: ${problem}.`);
			const pool = await options.loadPool();
			const ratings = new Map<string, number>();
			for (const bucket of pool.buckets) {
				for (const puzzle of bucket.puzzles) ratings.set(puzzle.id, puzzle.rating);
			}
			const puzzles = request.puzzles.map((puzzle, index) => {
				const rating = ratings.get(puzzle.puzzle_id);
				if (rating === undefined) {
					throw new RushRunRejectedError(
						`Run tidak sah: puzzles[${index}] ${puzzle.puzzle_id} bukan puzzle pool rush.`
					);
				}
				return { ...puzzle, rating };
			});
			const startedAt = new Date(request.started_at).toISOString();
			const endedAt = new Date(request.ended_at).toISOString();
			const fresh: NewRushRun = {
				client_run_id: request.client_run_id,
				mode: request.mode,
				seed: request.seed,
				score: puzzles.filter((puzzle) => puzzle.solved).length,
				strikes: puzzles.filter((puzzle) => !puzzle.solved).length,
				duration_ms: Date.parse(endedAt) - Date.parse(startedAt),
				started_at: startedAt,
				ended_at: endedAt,
				puzzles
			};

			const db = await options.db();
			const tx = db.transaction('rush_runs', 'readwrite');
			const existing = await tx.store.index('client_run_id').get(request.client_run_id);
			if (existing) {
				await tx.done;
				if (!sameRun(existing, request)) throw new RushRunConflictError(request.client_run_id);
				return existing;
			}
			// `id` diisi autoIncrement; tipe store menuntutnya, jadi dikosongkan lewat cast.
			const id = await tx.store.add(fresh as StoredRushRun);
			await tx.done;
			return { ...fresh, id };
		},

		/** Run terbaru (paling banyak `limit`) dan skor terbaik per mode dari semua run. */
		listRuns: async (limit = DEFAULT_HISTORY_LIMIT): Promise<RushHistory> => {
			const runs = await allRuns();
			return {
				runs: [...runs].sort(newestFirst).slice(0, limit).map(summaryOf),
				best: bestByMode(runs)
			};
		},

		/** Satu run beserta puzzle-nya; `RushRunNotFoundError` bila tidak ada. */
		getRun: async (id: number): Promise<RushRun> => {
			const run = await (await options.db()).get('rush_runs', id);
			if (!run) throw new RushRunNotFoundError(id);
			return run;
		}
	};
}

export type LocalRushApi = ReturnType<typeof createLocalRushApi>;
