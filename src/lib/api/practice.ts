// Tipe run latihan, mengikuti kontrak api/docs/practice-api.md. Run kini disimpan di perangkat
// (`#lib/practice/local.ts`), tetapi bentuknya dipertahankan sama dengan respons api.

import type { Puzzle } from './puzzle.ts';

export type PracticeRunStatus = 'running' | 'completed' | 'abandoned';
export type PracticePuzzleStatus = 'pending' | 'solved' | 'skipped';

/** Isi puzzle yang disalin ke run saat run dimulai, agar run bisa dimainkan tanpa berkas band. */
export type RunPuzzleContent = Pick<Puzzle, 'fen' | 'moves' | 'alternatives' | 'rating'>;

export interface PracticeRunPuzzle {
	/** Urutan main, mulai dari 1; kunci puzzle di dalam run. */
	position: number;
	puzzle_id: string;
	set: string;
	status: PracticePuzzleStatus;
	first_try: boolean | null;
	wrong_moves: number;
	duration_ms: number | null;
	answered_at: string | null;
	/**
	 * Salinan isi puzzle saat run dimulai. Tidak ada pada run yang dimulai sebelum salinan ini
	 * disimpan; puzzle run itu dibaca dari berkas band.
	 */
	content?: RunPuzzleContent;
}

export interface PracticeRunSummary {
	total: number;
	pending: number;
	solved: number;
	skipped: number;
	/** Rasio 0–1, null bila belum ada yang dijawab. */
	first_try_accuracy: number | null;
	total_duration_ms: number;
	median_duration_ms: number | null;
	/** `position` puzzle yang perlu diulang, urut naik. */
	to_review: number[];
}

export interface PracticeRun {
	id: number;
	collection: string;
	/** Batas bawah rating band sesi. */
	band: number;
	session_number: number;
	status: PracticeRunStatus;
	started_at: string;
	ended_at: string | null;
	puzzles: PracticeRunPuzzle[];
	summary: PracticeRunSummary;
}

export interface AnswerPuzzleRequest {
	status: Exclude<PracticePuzzleStatus, 'pending'>;
	/** true hanya bila status 'solved' dan wrong_moves 0. */
	first_try: boolean;
	wrong_moves: number;
	/** null bila durasi tidak diukur. */
	duration_ms: number | null;
}

export interface AnswerPuzzleResponse {
	puzzle: PracticeRunPuzzle;
	run: Pick<PracticeRun, 'id' | 'status' | 'ended_at'>;
	summary: PracticeRunSummary;
}

/** Elemen `runs[]` dari `GET /practice-runs?...`: run tanpa `puzzles[]`. */
export interface SessionRun extends Omit<PracticeRun, 'puzzles'> {
	/** `false` bila isi puzzle run berbeda dari isi sesi saat ini (urutan tidak dihitung). */
	hash_matches_current: boolean;
}

export interface SessionRunsResponse {
	/** Terbaru dulu. */
	runs: SessionRun[];
}

export type HistoryRun = Pick<
	SessionRun,
	'id' | 'started_at' | 'ended_at' | 'status' | 'hash_matches_current' | 'summary'
>;

export type HistoryResult = Pick<
	PracticeRunPuzzle,
	'status' | 'first_try' | 'wrong_moves' | 'duration_ms'
>;

export interface HistoryPuzzle {
	/** Urutan di sesi saat ini, bisa berbeda dari posisinya di run lama. */
	position: number;
	puzzle_id: string;
	set: string;
	/** Sejajar dengan `PracticeHistory.runs`; `null` bila puzzle tidak ada di run itu. */
	results: (HistoryResult | null)[];
}

export interface TrendPoint {
	run_id: number;
	ended_at: string;
	first_try_accuracy: number | null;
	median_duration_ms: number | null;
	total_duration_ms: number;
}

export interface PracticeHistory {
	collection: string;
	band: number;
	session_number: number;
	/** Terbaru dulu. */
	runs: HistoryRun[];
	/** Puzzle sesi saat ini dalam urutan main. */
	puzzles: HistoryPuzzle[];
	/** Run `completed` dengan hash cocok, terlama dulu. */
	trend: TrendPoint[];
	/**
	 * Asal daftar `puzzles`: `session` dari isi sesi saat ini, `run` dari run terbaru bila isi sesi
	 * tidak tersedia (berkas band tidak ada di perangkat saat offline, atau sesinya tidak ada lagi).
	 */
	current_from: 'session' | 'run';
}

/** Sesi asal sebuah run, untuk dibandingkan atau dijadikan `?sesi=`. */
export function runSessionRef(run: Pick<PracticeRun, 'collection' | 'band' | 'session_number'>) {
	return { collection: run.collection, band: run.band, number: run.session_number };
}
