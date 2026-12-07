// Tipe Puzzle Rush, mengikuti kontrak api/docs/puzzle-rush-api.md. Run kini disimpan di perangkat
// (`#lib/rush/local.ts`), tetapi bentuknya dipertahankan sama dengan respons api.

import type { Puzzle } from './puzzle.ts';

export type RushMode = 'blitz_3m' | 'blitz_5m' | 'survival';

export const RUSH_MODE_IDS: readonly RushMode[] = ['blitz_3m', 'blitz_5m', 'survival'];

export function isRushMode(value: unknown): value is RushMode {
	return typeof value === 'string' && (RUSH_MODE_IDS as readonly string[]).includes(value);
}

/** Puzzle dari pool rush: tanpa `alternatives` maupun `difficulty`, dengan rating dari pool. */
export interface RushPuzzle extends Puzzle {
	rating: number;
}

export interface RushLadderRequest {
	mode: RushMode;
	/** Kosong atau `null`: server membuat seed baru. */
	seed?: number | null;
}

export interface RushLadder {
	mode: RushMode;
	/** Wajib dikirim balik apa adanya saat run disimpan. */
	seed: number;
	/** Terurut dari yang termudah; tidak ada `id` ganda. */
	puzzles: RushPuzzle[];
}

export interface RushPuzzleAttempt {
	/** Urutan dalam run, mulai 1, tanpa loncatan. */
	position: number;
	puzzle_id: string;
	solved: boolean;
	duration_ms: number;
}

export interface RecordRushRunRequest {
	/** Kunci idempoten buatan klien; dipakai lagi saat kiriman diulang. */
	client_run_id: string;
	mode: RushMode;
	seed: number;
	started_at: string;
	ended_at: string;
	puzzles: RushPuzzleAttempt[];
}

export interface RushRunSummary {
	id: number;
	client_run_id: string;
	mode: RushMode;
	seed: number;
	/** Jumlah puzzle benar, dihitung server. */
	score: number;
	/** Jumlah puzzle salah, dihitung server. */
	strikes: number;
	duration_ms: number;
	started_at: string;
	ended_at: string;
}

export interface RushRunPuzzle extends RushPuzzleAttempt {
	rating: number;
}

export interface RushRun extends RushRunSummary {
	puzzles: RushRunPuzzle[];
}

export interface RushHistory {
	/** Terbaru dulu. */
	runs: RushRunSummary[];
	/** Run dengan skor tertinggi per mode dari semua run; `null` bila mode belum pernah dimainkan. */
	best: Record<RushMode, RushRunSummary | null>;
}
