// Tipe Ranked: tangga rating melawan Maia per tahap bidak (Pion sampai Raja), seluruhnya di
// perangkat. Bentuknya mengikuti Maia challenge di api (snake_case). Rating berubah tetap menurut
// hasil game; analisis Stockfish sesudah game hanya untuk review dan tidak memengaruhi rating.

import type { Color } from 'chessground/types';
import type { GameResult, GameTermination } from '#lib/chess/ending.ts';
import type { BandPiece } from '#lib/puzzle/band.ts';

/** Tahap Ranked, dinamai menurut bidak tingkatnya. */
export type RankedStage = BandPiece;

/** `completed`: target tahap tercapai (lolos). `abandoned`: diakhiri sebelum target. */
export type RankedChallengeStatus = 'active' | 'completed' | 'abandoned';

/** Game langsung dinilai saat selesai, jadi tidak ada status di antara keduanya. */
export type RankedGameStatus = 'in_progress' | 'rated';

/** Dari sudut pandang pemain. */
export type RankedGameResult = GameResult;

export type RankedGameTermination = GameTermination;

/** Evaluasi engine dari sudut putih: centipawn, atau mat dalam n langkah (0: pihak giliran sudah mat). */
export interface EngineEval {
	cp?: number;
	mate?: number;
}

/**
 * Hasil analisis Stockfish atas satu game, dari posisi awal sampai posisi akhir. Metrik (akurasi,
 * jumlah blunder) dihitung dari `evals` saat dibaca, bukan disimpan.
 */
export interface GameAnalysis {
	/** Versi aturan analisis (engine, jumlah node, rumus metrik); lihat `ANALYSIS_VERSION`. */
	version: string;
	engine: string;
	nodes: number;
	/** Satu per posisi: `evals[0]` posisi awal, `evals[n]` sesudah langkah ke-n. */
	evals: EngineEval[];
	/** Langkah terbaik engine (UCI) di tiap posisi, sejajar dengan `evals`; `''` bila tidak ada. */
	best: string[];
	analyzed_at: string;
}

export interface RankedGame {
	game_number: number;
	player_color: Color;
	maia_elo: number;
	rating_before: number;
	/** `null` selama game berjalan. Delta efektif, sudah memperhitungkan batas bawah tahap. */
	rating_delta: number | null;
	rating_after: number | null;
	/** Aturan penilaian yang dipakai, mis. `'fixed-10'`. */
	rating_rule: string | null;
	status: RankedGameStatus;
	result: RankedGameResult | null;
	termination: RankedGameTermination | null;
	/** UCI dari posisi awal, termasuk langkah Maia. Kosong selama game berjalan. */
	moves: string[];
	/** Lama tiap ply dalam ms, sejajar dengan `moves`. */
	move_times_ms: number[];
	started_at: string;
	ended_at: string | null;
	/**
	 * PGN game, dibentuk saat dinilai. `null` bila langkahnya tidak bisa dimainkan ulang; tidak ada
	 * di game berjalan dan game yang dinilai sebelum PGN disimpan (bentuk lewat `rankedGamePgn`).
	 */
	pgn?: string | null;
	/** Analisis Stockfish sesudah game; tidak ada sebelum selesai dianalisis. */
	analysis?: GameAnalysis;
}

/** Satu percobaan menempuh satu tahap, beserta semua game-nya. */
export interface RankedChallenge {
	id: number;
	stage: RankedStage;
	/** Rating awal, sekaligus batas bawah rating selama tahap ini. */
	start_rating: number;
	target_rating: number;
	/** Jam semua game tahap ini; selalu salah satu preset `TIME_CONTROLS`. */
	initial_ms: number;
	increment_ms: number;
	/** Commit model Maia saat tahap dimulai. */
	model_version: string;
	status: RankedChallengeStatus;
	created_at: string;
	ended_at: string | null;
	/** Urut menurut `game_number`, mulai 1. */
	games: RankedGame[];
}

export interface CreateRankedChallengeRequest {
	stage: RankedStage;
	initial_ms: number;
	increment_ms: number;
}

export interface FinishRankedGameRequest {
	result: RankedGameResult;
	termination: RankedGameTermination;
	moves: string[];
	move_times_ms: number[];
}

/** Game yang baru dimulai atau dinilai, beserta tahapnya (bisa sudah `completed`). */
export interface RankedGameResponse {
	game: RankedGame;
	challenge: RankedChallenge;
}

/** Penghentian yang sah untuk tiap hasil, seperti aturan Maia challenge di api. */
const TERMINATIONS_BY_RESULT: Record<RankedGameResult, readonly RankedGameTermination[]> = {
	win: ['checkmate', 'resign', 'timeout'],
	loss: ['checkmate', 'resign', 'timeout', 'abandoned'],
	draw: ['stalemate', 'threefold', 'insufficient_material', 'fifty_move', 'timeout_insufficient']
};

const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/** Pelanggaran pertama body finish, atau `null` bila sah. */
export function finishProblem(request: FinishRankedGameRequest): string | null {
	const allowed = TERMINATIONS_BY_RESULT[request.result] as
		readonly RankedGameTermination[] | undefined;
	if (!allowed?.includes(request.termination)) {
		return 'Hasil dan cara partai berakhir tidak cocok.';
	}
	if (!Array.isArray(request.moves) || !Array.isArray(request.move_times_ms)) {
		return 'Langkah partai tidak terbaca.';
	}
	if (request.moves.length !== request.move_times_ms.length) {
		return 'Jumlah langkah dan catatan waktunya harus sama.';
	}
	if (!request.moves.every((move) => typeof move === 'string' && UCI_PATTERN.test(move))) {
		return 'Langkah partai tidak terbaca.';
	}
	if (!request.move_times_ms.every((ms) => Number.isFinite(ms) && ms >= 0)) {
		return 'Catatan waktu langkah tidak sah.';
	}
	return null;
}
