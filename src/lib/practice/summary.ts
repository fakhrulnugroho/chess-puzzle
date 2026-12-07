// Perhitungan run latihan yang dulu dikerjakan server (`api/internal/service/practice_run_service.go`
// dan validasi jawaban di `practice_run_controller.go`). Fungsi murni: tanpa IndexedDB, agar mudah
// dites dan hasilnya sama dengan server untuk data yang sama.

import type {
	AnswerPuzzleRequest,
	HistoryPuzzle,
	HistoryResult,
	HistoryRun,
	PracticeHistory,
	PracticeRunPuzzle,
	PracticeRunSummary,
	TrendPoint
} from '#lib/api/practice.ts';
import type { PracticeSessionActiveRun, PracticeSessionRef } from '#lib/api/puzzle.ts';
import { formatSessionRef } from '#lib/api/puzzle.ts';
import type { StoredPracticeRun } from '#lib/storage/db.ts';

/**
 * Rekap hasil puzzle sebuah run, urut posisi. Puzzle yang dilewati atau tidak benar di percobaan
 * pertama masuk `to_review`; median durasi dibulatkan ke bawah.
 */
export function summarize(puzzles: readonly PracticeRunPuzzle[]): PracticeRunSummary {
	const summary: PracticeRunSummary = {
		total: puzzles.length,
		pending: 0,
		solved: 0,
		skipped: 0,
		first_try_accuracy: null,
		total_duration_ms: 0,
		median_duration_ms: null,
		to_review: []
	};
	let firstTry = 0;
	const durations: number[] = [];
	for (const puzzle of puzzles) {
		if (puzzle.status === 'pending') {
			summary.pending++;
			continue;
		}
		if (puzzle.status === 'solved') summary.solved++;
		else summary.skipped++;
		if (puzzle.first_try === true) firstTry++;
		if (puzzle.status === 'skipped' || puzzle.first_try === false) {
			summary.to_review.push(puzzle.position);
		}
		if (puzzle.duration_ms !== null) {
			durations.push(puzzle.duration_ms);
			summary.total_duration_ms += puzzle.duration_ms;
		}
	}

	const answered = summary.solved + summary.skipped;
	if (answered > 0) summary.first_try_accuracy = firstTry / answered;
	if (durations.length > 0) {
		durations.sort((a, b) => a - b);
		const middle = Math.floor(durations.length / 2);
		summary.median_duration_ms =
			durations.length % 2 === 0
				? Math.floor((durations[middle - 1] + durations[middle]) / 2)
				: durations[middle];
	}
	return summary;
}

/** Kedua daftar memuat puzzle yang sama, tanpa memedulikan urutannya. */
export function samePuzzleSet(a: readonly string[], b: readonly string[]): boolean {
	if (a.length !== b.length) return false;
	const left = [...a].sort();
	const right = [...b].sort();
	return left.every((id, index) => id === right[index]);
}

/** Pesan galat bila hasil jawaban tidak sah, atau `null` bila sah. */
export function invalidResultReason(result: AnswerPuzzleRequest): string | null {
	if (result.status !== 'solved' && result.status !== 'skipped') {
		return 'status harus solved atau skipped';
	}
	if (!Number.isInteger(result.wrong_moves) || result.wrong_moves < 0) {
		return 'wrong_moves harus bilangan bulat tidak negatif';
	}
	if (
		result.duration_ms !== null &&
		!(Number.isFinite(result.duration_ms) && result.duration_ms >= 0)
	) {
		return 'duration_ms tidak boleh negatif';
	}
	if (result.first_try && (result.status !== 'solved' || result.wrong_moves !== 0)) {
		return 'first_try hanya boleh true bila status solved dan wrong_moves 0';
	}
	return null;
}

/** Puzzle sudah punya hasil yang persis sama dengan `result`. */
export function sameResult(puzzle: PracticeRunPuzzle, result: AnswerPuzzleRequest): boolean {
	return (
		puzzle.status === result.status &&
		puzzle.first_try === result.first_try &&
		puzzle.wrong_moves === result.wrong_moves &&
		puzzle.duration_ms === result.duration_ms
	);
}

/** Run satu sesi, terbaru dulu: `started_at` turun, lalu `id` turun. */
export function newestFirst<T extends Pick<StoredPracticeRun, 'id' | 'started_at'>>(
	runs: T[]
): T[] {
	return [...runs].sort((a, b) =>
		a.started_at === b.started_at ? b.id - a.id : a.started_at < b.started_at ? 1 : -1
	);
}

/** Satu puzzle sesi saat ini: id dan set asalnya. */
export interface CurrentPuzzle {
	id: string;
	set: string;
}

/** Daftar puzzle sebuah run dalam urutan main, pengganti isi sesi saat isi sesi tidak tersedia. */
export function runCurrentPuzzles(run: Pick<StoredPracticeRun, 'puzzles'>): CurrentPuzzle[] {
	return [...run.puzzles]
		.sort((a, b) => a.position - b.position)
		.map((puzzle) => ({ id: puzzle.puzzle_id, set: puzzle.set }));
}

/**
 * Riwayat satu sesi: hasil tiap run dicocokkan ke puzzle sesi saat ini lewat id, sehingga puzzle
 * yang pindah posisi tetap membawa riwayatnya. `runs` harus terbaru dulu. Trend hanya memuat run
 * `completed` yang isinya sama dengan sesi saat ini, terlama dulu. `currentFrom` mencatat asal
 * `current` (lihat `PracticeHistory.current_from`).
 */
export function buildHistory(
	ref: PracticeSessionRef,
	current: readonly CurrentPuzzle[],
	runs: readonly StoredPracticeRun[],
	currentFrom: PracticeHistory['current_from'] = 'session'
): PracticeHistory {
	const currentIds = current.map((puzzle) => puzzle.id);
	const summarized = runs.map((run) => ({
		run,
		summary: summarize(run.puzzles),
		matches: samePuzzleSet(
			run.puzzles.map((puzzle) => puzzle.puzzle_id),
			currentIds
		)
	}));

	const historyRuns: HistoryRun[] = summarized.map(({ run, summary, matches }) => ({
		id: run.id,
		started_at: run.started_at,
		ended_at: run.ended_at,
		status: run.status,
		hash_matches_current: matches,
		summary
	}));

	const byId = runs.map((run) => {
		const results = new Map<string, HistoryResult>();
		for (const puzzle of run.puzzles) {
			if (results.has(puzzle.puzzle_id)) continue;
			results.set(puzzle.puzzle_id, {
				status: puzzle.status,
				first_try: puzzle.first_try,
				wrong_moves: puzzle.wrong_moves,
				duration_ms: puzzle.duration_ms
			});
		}
		return results;
	});
	const puzzles: HistoryPuzzle[] = current.map((puzzle, index) => ({
		position: index + 1,
		puzzle_id: puzzle.id,
		set: puzzle.set,
		results: byId.map((results) => results.get(puzzle.id) ?? null)
	}));

	const trend: TrendPoint[] = [];
	for (const { run, summary, matches } of [...summarized].reverse()) {
		if (run.status !== 'completed' || !matches || run.ended_at === null) continue;
		trend.push({
			run_id: run.id,
			ended_at: run.ended_at,
			first_try_accuracy: summary.first_try_accuracy,
			median_duration_ms: summary.median_duration_ms,
			total_duration_ms: summary.total_duration_ms
		});
	}

	return {
		collection: ref.collection,
		band: ref.band,
		session_number: ref.number,
		runs: historyRuns,
		puzzles,
		trend,
		current_from: currentFrom
	};
}

/** Status latihan semua sesi, dalam bentuk yang dipakai katalog sesi. */
export interface SessionStats {
	/** Jumlah run `completed` per sesi, berkunci `formatSessionRef`. Sesi tanpa entri bernilai 0. */
	completed: ReadonlyMap<string, number>;
	/** Run yang sedang berjalan, atau `null`. */
	activeRun: PracticeSessionActiveRun | null;
}

export const EMPTY_STATS: SessionStats = { completed: new Map(), activeRun: null };

export function sessionStats(
	runs: Iterable<
		Pick<StoredPracticeRun, 'id' | 'collection' | 'band' | 'session_number' | 'status'>
	>
): SessionStats {
	const completed = new Map<string, number>();
	let activeRun: PracticeSessionActiveRun | null = null;
	for (const run of runs) {
		const ref = { collection: run.collection, band: run.band, number: run.session_number };
		if (run.status === 'completed') {
			const key = formatSessionRef(ref);
			completed.set(key, (completed.get(key) ?? 0) + 1);
		} else if (run.status === 'running') {
			activeRun = { id: run.id, ...ref };
		}
	}
	return { completed, activeRun };
}
