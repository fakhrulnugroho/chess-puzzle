// Hasil partai melawan Maia dari sudut pandang pemain, dipakai main bebas dan Ranked.

import type { Chess } from 'chess.js';
import type { Color } from 'chessground/types';
import { timeoutWinner } from './clock.ts';
import { gameStatus } from './rules.ts';

/** Dari sudut pandang pemain. */
export type GameResult = 'win' | 'loss' | 'draw';

export type GameTermination =
	| 'checkmate'
	| 'resign'
	| 'timeout'
	| 'stalemate'
	| 'threefold'
	| 'insufficient_material'
	| 'fifty_move'
	| 'timeout_insufficient'
	/** Partainya hilang dari perangkat, atau tahap Ranked diakhiri saat game berjalan: dihitung kalah. */
	| 'abandoned';

export type GameEnding = { result: GameResult; termination: GameTermination };

/**
 * Hasil dan cara berakhir partai yang sudah selesai di papan atau karena waktu, dari sudut pandang
 * pemain; `null` selama partai berjalan. Waktu habis saat lawannya tidak punya bahan untuk
 * skakmat berarti remis `timeout_insufficient`.
 */
export function gameEnding(
	chess: Chess,
	playerColor: Color,
	flagged: Color | null
): GameEnding | null {
	const outcome = (winner: Color): GameResult => (winner === playerColor ? 'win' : 'loss');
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
