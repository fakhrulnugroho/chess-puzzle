// Aturan alur practice run di halaman latihan, dipisah dari komponen agar bisa dites.

import type {
	AnswerPuzzleRequest,
	PracticeRun,
	PracticeRunPuzzle,
	PracticeRunSummary
} from '#lib/api/practice.ts';
import type { PracticeSessionRef } from '#lib/api/puzzle.ts';

export type StartDecision =
	/** Tidak ada run berjalan: mulai run baru untuk sesi ini. */
	| { kind: 'start' }
	/** Run berjalan untuk sesi yang sama: lanjutkan. */
	| { kind: 'resume'; run: PracticeRun }
	/** Run berjalan untuk sesi lain: user memilih lanjutkan run itu atau tinggalkan. */
	| { kind: 'conflict'; run: PracticeRun };

export function isSameSession(
	run: Pick<PracticeRun, 'provider' | 'collection' | 'session_number'>,
	ref: PracticeSessionRef
): boolean {
	return (
		run.provider === ref.provider &&
		run.collection === ref.collection &&
		run.session_number === ref.number
	);
}

/** Langkah pertama saat membuka sesi `ref`, dari run yang sedang berjalan (`practiceApi.getActive`). */
export function decideStart(active: PracticeRun | null, ref: PracticeSessionRef): StartDecision {
	if (!active) return { kind: 'start' };
	return isSameSession(active, ref)
		? { kind: 'resume', run: active }
		: { kind: 'conflict', run: active };
}

/**
 * Puzzle `pending` berikutnya sesudah posisi `after` (atau dari awal bila `null`), dengan puzzle
 * yang sudah dijawab di klien tapi mungkin belum terkirim ikut dilewati. Bila tidak ada lagi
 * sesudah `after`, pencarian berputar ke awal agar puzzle `pending` yang terlewat tetap dimainkan.
 * `null` bila semua puzzle sudah dijawab.
 */
export function nextPending(
	puzzles: readonly PracticeRunPuzzle[],
	after: number | null,
	answered: ReadonlySet<number>
): PracticeRunPuzzle | null {
	const open = puzzles
		.filter((puzzle) => puzzle.status === 'pending' && !answered.has(puzzle.position))
		.sort((a, b) => a.position - b.position);
	if (after === null) return open[0] ?? null;
	return open.find((puzzle) => puzzle.position > after) ?? open[0] ?? null;
}

/** Hasil untuk puzzle yang isinya tidak ada lagi di server (`404`): dilewati tanpa durasi. */
export function missingPuzzleResult(): AnswerPuzzleRequest {
	return { status: 'skipped', first_try: false, wrong_moves: 0, duration_ms: null };
}

/** Progres sebuah run: jumlah puzzle yang sudah dijawab (solved atau skipped) dari total. */
export function runProgress(summary: Pick<PracticeRunSummary, 'total' | 'pending'>): {
	answered: number;
	total: number;
	/** Rasio 0–1; 0 bila run tidak berisi puzzle. */
	ratio: number;
} {
	const answered = summary.total - summary.pending;
	return {
		answered,
		total: summary.total,
		ratio: summary.total > 0 ? answered / summary.total : 0
	};
}

/** `0.8333` → `83%`; `null` → `–`. */
export function formatAccuracy(ratio: number | null): string {
	return ratio === null ? '–' : `${Math.round(ratio * 100)}%`;
}

/** Milidetik ke teks singkat: `45 dtk`, `3 mnt 5 dtk`, `1 jam 2 mnt`; `null` → `–`. */
export function formatDuration(ms: number | null): string {
	if (ms === null) return '–';
	const totalSeconds = Math.round(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) return `${hours} jam ${minutes} mnt`;
	if (minutes > 0) return seconds > 0 ? `${minutes} mnt ${seconds} dtk` : `${minutes} mnt`;
	return `${seconds} dtk`;
}
