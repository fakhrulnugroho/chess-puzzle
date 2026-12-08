// Aturan alur Ranked di klien, tanpa I/O: pengaturan partai dari game yang dimulai, body finish
// dari partai, apa yang dilakukan terhadap partai yang tersimpan di perangkat, dan label riwayat.

import type { Chess } from 'chess.js';
import type { Color } from 'chessground/types';
import { errorMessage } from '#lib/api/puzzle.ts';
import type {
	FinishRankedGameRequest,
	RankedChallenge,
	RankedGame,
	RankedGameResult,
	RankedGameTermination
} from '#lib/api/ranked.ts';
import { findTimeControl, timeoutWinner } from '#lib/chess/clock.ts';
import { gameStatus } from '#lib/chess/rules.ts';
import type { GameSettings, GameState } from '#lib/chess/saved-game.ts';
import { RankedError } from './local.ts';
import type { RankedGameRecord } from './saved.ts';

/**
 * Pengaturan partai dari game yang dimulai: warna dan level Maia dari game, jam dari tahap. Jam
 * yang bukan preset ditolak (`null`) karena partainya tidak bisa disimpan.
 */
export function rankedGameSettings(
	challenge: Pick<RankedChallenge, 'initial_ms' | 'increment_ms'>,
	game: Pick<RankedGame, 'player_color' | 'maia_elo'>
): GameSettings | null {
	const timeControl = findTimeControl({
		initialMs: challenge.initial_ms,
		incrementMs: challenge.increment_ms
	});
	if (!timeControl) return null;
	return { playerColor: game.player_color, elo: game.maia_elo, timeControl };
}

/**
 * Hasil dan cara berakhir partai yang sudah selesai di papan atau karena waktu, dari sudut pandang
 * pemain; `null` selama partai berjalan. Waktu habis saat lawannya tidak punya bahan untuk
 * skakmat berarti remis `timeout_insufficient`.
 */
export function gameEnding(
	chess: Chess,
	playerColor: Color,
	flagged: Color | null
): Pick<FinishRankedGameRequest, 'result' | 'termination'> | null {
	const outcome = (winner: Color): RankedGameResult => (winner === playerColor ? 'win' : 'loss');
	if (flagged) {
		const winner = timeoutWinner(chess, flagged);
		return winner === null
			? { result: 'draw', termination: 'timeout_insufficient' }
			: { result: outcome(winner), termination: 'timeout' };
	}
	const status = gameStatus(chess);
	switch (status.kind) {
		case 'playing':
			return null;
		case 'checkmate':
			return { result: outcome(status.winner), termination: 'checkmate' };
		case 'stalemate':
			return { result: 'draw', termination: 'stalemate' };
		case 'draw':
			return {
				result: 'draw',
				termination:
					status.reason === 'insufficient'
						? 'insufficient_material'
						: status.reason === 'threefold'
							? 'threefold'
							: 'fifty_move'
			};
	}
}

function playedMoves(game: GameState): Pick<FinishRankedGameRequest, 'moves' | 'move_times_ms'> {
	return {
		moves: game.chess.history({ verbose: true }).map((move) => move.lan),
		move_times_ms: [...game.moveTimesMs]
	};
}

/** Body finish untuk partai yang berakhir di papan atau karena waktu; `null` bila masih berjalan. */
export function endingRequest(game: GameState): FinishRankedGameRequest | null {
	const ending = gameEnding(game.chess, game.settings.playerColor, game.flagged);
	return ending ? { ...ending, ...playedMoves(game) } : null;
}

/** Body finish saat pemain menyerah. */
export function resignRequest(game: GameState): FinishRankedGameRequest {
	return { result: 'loss', termination: 'resign', ...playedMoves(game) };
}

/** Body finish untuk game yang partainya tidak ada di perangkat: dihitung kalah. */
export function abandonRequest(): FinishRankedGameRequest {
	return { result: 'loss', termination: 'abandoned', moves: [], move_times_ms: [] };
}

export type ResumeAction =
	/** Game berjalan dan partainya ada di perangkat: lanjutkan. */
	| { kind: 'resume'; gameNumber: number }
	/** Partai sudah selesai di perangkat tetapi hasilnya belum tercatat. */
	| { kind: 'finish'; gameNumber: number }
	/** Game berjalan tetapi partainya tidak ada di perangkat (mis. data browser dihapus). */
	| { kind: 'lost'; gameNumber: number }
	/** Tidak ada game berjalan; `discardLocal` bila partai di perangkat sudah basi. */
	| { kind: 'none'; discardLocal: boolean };

/**
 * Apa yang dilakukan terhadap game tahap aktif, dari partai di perangkat dan game tercatat.
 * Partai yang bukan milik game berjalan dianggap basi, mis. hasilnya sudah tercatat tetapi
 * partainya belum sempat dihapus.
 */
export function resumeAction(
	challenge: Pick<RankedChallenge, 'id' | 'games'>,
	stored: RankedGameRecord | null
): ResumeAction {
	const running = challenge.games.find((game) => game.status === 'in_progress');
	const local =
		stored && stored.challengeId === challenge.id && stored.gameNumber === running?.game_number
			? stored
			: null;
	if (running && local) {
		return { kind: local.pendingFinish ? 'finish' : 'resume', gameNumber: running.game_number };
	}
	if (running) return { kind: 'lost', gameNumber: running.game_number };
	return { kind: 'none', discardLocal: stored !== null };
}

/** Pesan galat untuk pengguna: galat Ranked sudah berbahasa Indonesia. */
export function rankedErrorMessage(error: unknown): string {
	if (error instanceof RankedError) return error.message;
	return errorMessage(error);
}

export const RESULT_LABELS: Record<RankedGameResult, string> = {
	win: 'Menang',
	loss: 'Kalah',
	draw: 'Remis'
};

/** Cara game berakhir; skakmat tidak diberi label karena sudah tersirat dari hasilnya. */
const TERMINATION_LABELS: Record<RankedGameTermination, string | null> = {
	checkmate: null,
	resign: 'menyerah',
	timeout: 'waktu habis',
	stalemate: 'stalemate',
	threefold: 'pengulangan 3 kali',
	insufficient_material: 'materi tidak cukup',
	fifty_move: 'aturan 50 langkah',
	timeout_insufficient: 'waktu habis, materi tidak cukup',
	abandoned: 'ditinggal'
};

/** Label satu game di riwayat, mis. `Menang · waktu habis`; `null` selama game berjalan. */
export function gameResultLabel(game: Pick<RankedGame, 'result' | 'termination'>): string | null {
	if (!game.result) return null;
	const how = game.termination ? TERMINATION_LABELS[game.termination] : null;
	return how ? `${RESULT_LABELS[game.result]} · ${how}` : RESULT_LABELS[game.result];
}

/** Tanggal untuk riwayat, mis. `8 Des 2026`; `–` bila tidak terbaca. */
export function formatRankedDate(iso: string, timeZone?: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '–';
	return new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone
	}).format(date);
}
