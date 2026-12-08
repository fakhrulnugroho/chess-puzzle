// PGN game Ranked, dibentuk dari game dan tahapnya.

import type { RankedChallenge, RankedGame } from '#lib/api/ranked.ts';
import { buildPgn } from '#lib/chess/pgn.ts';
import { stageInfo } from './stages.ts';

/** PGN game Ranked; `null` bila langkahnya tidak bisa dimainkan ulang. */
export function rankedGamePgn(
	challenge: Pick<RankedChallenge, 'stage' | 'initial_ms' | 'increment_ms'>,
	game: RankedGame
): string | null {
	const name = stageInfo(challenge.stage)?.name ?? challenge.stage;
	return buildPgn({
		event: `Skaq+ Ranked · Tahap ${name}`,
		round: String(game.game_number),
		playerColor: game.player_color,
		playerElo: game.rating_before,
		maiaElo: game.maia_elo,
		timeControl: { initialMs: challenge.initial_ms, incrementMs: challenge.increment_ms },
		result: game.result,
		termination: game.termination,
		moves: game.moves,
		moveTimesMs: game.move_times_ms,
		startedAt: game.started_at
	});
}

/** PGN tersimpan game, atau dibentuk dari datanya untuk game yang dinilai sebelum PGN disimpan. */
export function storedRankedPgn(
	challenge: Pick<RankedChallenge, 'stage' | 'initial_ms' | 'increment_ms'>,
	game: RankedGame
): string | null {
	if (game.status !== 'rated') return null;
	return game.pgn !== undefined ? game.pgn : rankedGamePgn(challenge, game);
}
