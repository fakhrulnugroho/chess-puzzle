// Run Puzzle Rush yang sedang dimainkan di perangkat ini. Server baru menerima run sesudah
// selesai, jadi selama dimainkan run hanya ada di sini; ditulis sesudah tiap puzzle dijawab agar
// bisa dilanjutkan setelah halaman dimuat ulang atau aplikasi ditutup.

import { isRushMode, type RushPuzzle } from '#lib/api/puzzle-rush.ts';
import { MAX_PUZZLE_MS, type RushAttempt, type RushRunState } from './rules.ts';

/** Kunci localStorage run Puzzle Rush yang sedang berjalan. */
export const RUSH_RUN_KEY = 'chess-coach:puzzle-rush-run';

const VERSION = 1;

export function serializeRun(run: RushRunState): string {
	return JSON.stringify({ version: VERSION, ...run });
}

/** Pulihkan run tersimpan; data rusak, versi lain, atau bentuk yang tidak sah → `null`. */
export function restoreRun(raw: string | null): RushRunState | null {
	if (!raw) return null;
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof data !== 'object' || data === null) return null;
	const value = data as Record<string, unknown>;
	if (value.version !== VERSION) return null;

	const { clientRunId, mode, seed, puzzles, startedAt, attempts, index } = value;
	const valid =
		typeof clientRunId === 'string' &&
		clientRunId.length > 0 &&
		clientRunId.length <= 64 &&
		isRushMode(mode) &&
		isNonNegativeInt(seed) &&
		Array.isArray(puzzles) &&
		puzzles.length > 0 &&
		puzzles.every(isRushPuzzle) &&
		typeof startedAt === 'number' &&
		Number.isFinite(startedAt) &&
		Array.isArray(attempts) &&
		attempts.every(isAttempt) &&
		isNonNegativeInt(index) &&
		index <= puzzles.length &&
		attempts.length <= index;
	if (!valid) return null;

	return {
		clientRunId,
		mode,
		seed,
		puzzles,
		startedAt,
		attempts,
		index
	};
}

function isNonNegativeInt(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isRushPuzzle(value: unknown): value is RushPuzzle {
	if (typeof value !== 'object' || value === null) return false;
	const puzzle = value as Record<string, unknown>;
	return (
		typeof puzzle.id === 'string' &&
		typeof puzzle.fen === 'string' &&
		Array.isArray(puzzle.moves) &&
		puzzle.moves.every((move) => typeof move === 'string') &&
		typeof puzzle.rating === 'number'
	);
}

function isAttempt(value: unknown): value is RushAttempt {
	if (typeof value !== 'object' || value === null) return false;
	const attempt = value as Record<string, unknown>;
	return (
		typeof attempt.puzzle_id === 'string' &&
		typeof attempt.solved === 'boolean' &&
		isNonNegativeInt(attempt.duration_ms) &&
		attempt.duration_ms <= MAX_PUZZLE_MS &&
		typeof attempt.at === 'number' &&
		Number.isFinite(attempt.at)
	);
}

/** Run di localStorage perangkat ini, atau `null` bila tidak ada atau tidak terbaca. */
export function loadRun(): RushRunState | null {
	try {
		return restoreRun(localStorage.getItem(RUSH_RUN_KEY));
	} catch {
		return null;
	}
}

/** Simpan run; `null` menghapusnya. Penyimpanan yang ditolak (mis. mode privat) diabaikan. */
export function storeRun(run: RushRunState | null) {
	try {
		if (run === null) localStorage.removeItem(RUSH_RUN_KEY);
		else localStorage.setItem(RUSH_RUN_KEY, serializeRun(run));
	} catch {
		// abaikan
	}
}
