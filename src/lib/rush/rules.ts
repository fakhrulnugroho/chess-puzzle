// Aturan Puzzle Rush di klien. Server tidak menegakkan batas waktu maupun strike, jadi aturan
// mode ada di sini; server hanya menghitung skor dan strike dari payload yang dikirim.

import type {
	RecordRushRunRequest,
	RushLadder,
	RushMode,
	RushPuzzle
} from '#lib/api/puzzle-rush.ts';

const MINUTE = 60_000;

/** Puzzle salah sebanyak ini mengakhiri run di semua mode. */
export const MAX_STRIKES = 3;

/** Batas server: `ended_at` paling lama 24 jam sesudah `started_at`. */
export const MAX_RUN_MS = 24 * 60 * MINUTE;

/** Batas server untuk `duration_ms` satu puzzle. */
export const MAX_PUZZLE_MS = 86_400_000;

export type RushModeInfo = {
	mode: RushMode;
	label: string;
	/** `null`: tanpa batas waktu. */
	timeLimitMs: number | null;
	description: string;
};

export const RUSH_MODES: Record<RushMode, RushModeInfo> = {
	blitz_3m: {
		mode: 'blitz_3m',
		label: '3 menit',
		timeLimitMs: 3 * MINUTE,
		description: 'Pecahkan sebanyak mungkin dalam 3 menit.'
	},
	blitz_5m: {
		mode: 'blitz_5m',
		label: '5 menit',
		timeLimitMs: 5 * MINUTE,
		description: 'Pecahkan sebanyak mungkin dalam 5 menit.'
	},
	survival: {
		mode: 'survival',
		label: 'Survival',
		timeLimitMs: null,
		description: 'Tanpa batas waktu. Bertahan selama mungkin.'
	}
};

/** Hasil satu puzzle yang sudah dijawab dalam run. */
export type RushAttempt = {
	puzzle_id: string;
	solved: boolean;
	duration_ms: number;
	/** Waktu jam dinding (`Date.now()`) saat puzzle selesai dijawab. */
	at: number;
};

/** Run yang sedang dimainkan; disimpan utuh di perangkat agar bisa dilanjutkan. */
export type RushRunState = {
	clientRunId: string;
	mode: RushMode;
	seed: number;
	puzzles: RushPuzzle[];
	/** Waktu jam dinding (`Date.now()`) saat run dimulai. */
	startedAt: number;
	attempts: RushAttempt[];
	/** Indeks puzzle yang sedang dimainkan di `puzzles`, termasuk puzzle rusak yang dilewati. */
	index: number;
};

/**
 * `time`: waktu blitz habis. `strikes`: salah `MAX_STRIKES` kali. `exhausted`: tangga habis.
 * `expired`: run survival melewati batas 24 jam server. `quit`: diakhiri user.
 */
export type RushEndReason = 'time' | 'strikes' | 'exhausted' | 'expired' | 'quit';

export const END_REASON_TEXT: Record<RushEndReason, string> = {
	time: 'Waktu habis',
	strikes: `Salah ${MAX_STRIKES} kali`,
	exhausted: 'Semua puzzle sudah dimainkan',
	expired: 'Run melewati batas 24 jam',
	quit: 'Run diakhiri'
};

export function createRun(ladder: RushLadder, clientRunId: string, now: number): RushRunState {
	return {
		clientRunId,
		mode: ladder.mode,
		seed: ladder.seed,
		puzzles: ladder.puzzles,
		startedAt: now,
		attempts: [],
		index: 0
	};
}

export function runScore(run: Pick<RushRunState, 'attempts'>): number {
	return run.attempts.filter((attempt) => attempt.solved).length;
}

export function runStrikes(run: Pick<RushRunState, 'attempts'>): number {
	return run.attempts.filter((attempt) => !attempt.solved).length;
}

/** Puzzle yang sedang dimainkan, atau `null` bila tangga sudah habis. */
export function currentPuzzle(run: RushRunState): RushPuzzle | null {
	return run.puzzles[run.index] ?? null;
}

/** Batas akhir run pada jam dinding: waktu blitz, atau batas 24 jam untuk survival. */
export function runDeadline(run: Pick<RushRunState, 'mode' | 'startedAt'>): number {
	return run.startedAt + (RUSH_MODES[run.mode].timeLimitMs ?? MAX_RUN_MS);
}

/** Sisa waktu blitz pada saat `now`, tidak pernah negatif; `null` untuk mode tanpa waktu. */
export function remainingMs(run: Pick<RushRunState, 'mode' | 'startedAt'>, now: number) {
	if (RUSH_MODES[run.mode].timeLimitMs === null) return null;
	return Math.max(0, runDeadline(run) - now);
}

/** Catat jawaban puzzle yang sedang dimainkan, lalu pindah ke puzzle berikutnya. */
export function recordAttempt(
	run: RushRunState,
	solved: boolean,
	durationMs: number,
	now: number
): RushRunState {
	const puzzle = currentPuzzle(run);
	if (!puzzle) return run;
	const duration = Math.min(MAX_PUZZLE_MS, Math.max(0, Math.round(durationMs)));
	return {
		...run,
		attempts: [...run.attempts, { puzzle_id: puzzle.id, solved, duration_ms: duration, at: now }],
		index: run.index + 1
	};
}

/** Lewati puzzle yang datanya rusak tanpa mencatatnya, agar tidak menjadi strike. */
export function skipPuzzle(run: RushRunState): RushRunState {
	if (!currentPuzzle(run)) return run;
	return { ...run, index: run.index + 1 };
}

/** Alasan run berakhir pada saat `now`, atau `null` bila run masih berjalan. */
export function endReason(run: RushRunState, now: number): RushEndReason | null {
	if (runStrikes(run) >= MAX_STRIKES) return 'strikes';
	if (run.index >= run.puzzles.length) return 'exhausted';
	if (now >= runDeadline(run)) {
		return RUSH_MODES[run.mode].timeLimitMs === null ? 'expired' : 'time';
	}
	return null;
}

/**
 * Waktu berakhir run (jam dinding). Run yang habis karena strike atau tangga berakhir saat puzzle
 * terakhir dijawab; run yang habis waktunya berakhir tepat di batasnya. Hasilnya selalu di antara
 * `startedAt` dan batas run, agar diterima server walau run dipulihkan lama sesudahnya.
 */
export function runEndedAt(run: RushRunState, reason: RushEndReason, now: number): number {
	const deadline = runDeadline(run);
	const lastAt = run.attempts.at(-1)?.at ?? run.startedAt;
	let ended: number;
	if (reason === 'time') ended = deadline;
	else if (reason === 'quit') ended = now;
	else ended = lastAt;
	return Math.min(deadline, Math.max(run.startedAt, ended));
}

/** Payload `recordRun` (bentuk `POST /puzzle-rush/runs` api); `null` bila belum ada puzzle yang dijawab. */
export function buildRecordRequest(
	run: RushRunState,
	endedAt: number
): RecordRushRunRequest | null {
	if (run.attempts.length === 0) return null;
	return {
		client_run_id: run.clientRunId,
		mode: run.mode,
		seed: run.seed,
		started_at: new Date(run.startedAt).toISOString(),
		ended_at: new Date(Math.max(run.startedAt, endedAt)).toISOString(),
		puzzles: run.attempts.map((attempt, index) => ({
			position: index + 1,
			puzzle_id: attempt.puzzle_id,
			solved: attempt.solved,
			duration_ms: attempt.duration_ms
		}))
	};
}

/** Waktu berakhir dan payload run yang berakhir karena `reason` pada saat `now`. */
export function finalizeRun(
	run: RushRunState,
	reason: RushEndReason,
	now: number
): { endedAt: number; request: RecordRushRunRequest | null } {
	const endedAt = runEndedAt(run, reason, now);
	return { endedAt, request: buildRecordRequest(run, endedAt) };
}

/**
 * Kunci idempoten run. `crypto.randomUUID` hanya ada di secure context (HTTPS/localhost), jadi
 * dibuat dari `getRandomValues` bila tidak tersedia.
 */
export function newClientRunId(source: Pick<Crypto, 'getRandomValues'> & Partial<Crypto>): string {
	if (typeof source.randomUUID === 'function') return source.randomUUID();
	const bytes = source.getRandomValues(new Uint8Array(16));
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Halaman puzzle di Lichess untuk ID `lichess:<id>`; `null` bila ID tidak berformat itu. */
export function lichessPuzzleUrl(puzzleId: string): string | null {
	const match = /^lichess:([A-Za-z0-9]+)$/.exec(puzzleId);
	return match ? `https://lichess.org/training/${match[1]}` : null;
}

/** Tanggal dan jam run, mis. `5 Des 2026 09.00`; `–` bila tidak terbaca. */
export function formatRunDate(iso: string, timeZone?: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '–';
	return new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone
	}).format(date);
}

/** Nilai query `?id=` ke ID run; `null` bila bukan bilangan bulat positif. */
export function parseRunId(value: string | null): number | null {
	if (!value || !/^[1-9]\d*$/.test(value)) return null;
	const id = Number(value);
	return Number.isSafeInteger(id) ? id : null;
}
