// Riwayat main bebas melawan Maia di perangkat: partai yang selesai beserta PGN-nya, di IndexedDB
// (`maia_games`). Partai yang ditinggal sebelum selesai tidak dicatat.

import type { MaiaGameRecord, RecordMaiaGameRequest } from '#lib/api/maia-games.ts';
import { finishProblem } from '#lib/api/ranked.ts';
import { gameEnding } from '#lib/chess/ending.ts';
import { buildPgn } from '#lib/chess/pgn.ts';
import type { GameState } from '#lib/chess/saved-game.ts';
import type { NewMaiaGame, PuzzleDatabase, StoredMaiaGame } from '#lib/storage/db.ts';

/** Tag `Event` PGN partai main bebas. */
export const MAIA_GAME_EVENT = 'Skaq+ Lawan Maia';

/** Partai main bebas ditolak karena bentuknya tidak sah. */
export class MaiaGameRejectedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'MaiaGameRejectedError';
	}
}

/** Partai main bebas tidak ada di riwayat perangkat. */
export class MaiaGameNotFoundError extends Error {
	constructor(message = 'Partai ini tidak ada di riwayat.') {
		super(message);
		this.name = 'MaiaGameNotFoundError';
	}
}

/** Body pencatatan partai yang sudah selesai pada `endedAt`; `null` selama partai berjalan. */
export function maiaGameRequest(game: GameState, endedAt: number): RecordMaiaGameRequest | null {
	const { settings } = game;
	const ending = gameEnding(game.chess, settings.playerColor, game.flagged);
	if (!ending) return null;
	return {
		client_game_id: game.id,
		player_color: settings.playerColor,
		maia_elo: settings.elo,
		initial_ms: settings.timeControl?.initialMs ?? null,
		increment_ms: settings.timeControl?.incrementMs ?? null,
		...ending,
		moves: game.chess.history({ verbose: true }).map((move) => move.lan),
		move_times_ms: [...game.moveTimesMs],
		started_at: new Date(game.startedAt).toISOString(),
		ended_at: new Date(endedAt).toISOString()
	};
}

/** PGN partai main bebas; `null` bila langkahnya tidak bisa dimainkan ulang. */
export function maiaGamePgn(request: RecordMaiaGameRequest): string | null {
	const timed = request.initial_ms !== null && request.increment_ms !== null;
	return buildPgn({
		event: MAIA_GAME_EVENT,
		playerColor: request.player_color,
		playerElo: null,
		maiaElo: request.maia_elo,
		timeControl: timed
			? { initialMs: request.initial_ms as number, incrementMs: request.increment_ms as number }
			: null,
		result: request.result,
		termination: request.termination,
		moves: request.moves,
		moveTimesMs: request.move_times_ms,
		startedAt: request.started_at
	});
}

/** Pelanggaran pertama body pencatatan, atau `null` bila sah. */
function requestProblem(request: RecordMaiaGameRequest): string | null {
	if (typeof request.client_game_id !== 'string' || request.client_game_id.length === 0) {
		return 'Id partai tidak sah.';
	}
	if ((request.initial_ms === null) !== (request.increment_ms === null)) {
		return 'Waktu partai tidak sah.';
	}
	return finishProblem(request);
}

export interface LocalMaiaGamesApiOptions {
	db: () => Promise<PuzzleDatabase>;
}

export function createLocalMaiaGamesApi(options: LocalMaiaGamesApiOptions) {
	return {
		/**
		 * Catat partai yang selesai beserta PGN-nya. Partai dengan `client_game_id` yang sudah
		 * tercatat tidak dicatat lagi; record yang ada dikembalikan.
		 */
		record: async (request: RecordMaiaGameRequest): Promise<MaiaGameRecord> => {
			const problem = requestProblem(request);
			if (problem) throw new MaiaGameRejectedError(problem);
			const fresh: NewMaiaGame = {
				...request,
				moves: [...request.moves],
				move_times_ms: [...request.move_times_ms],
				pgn: maiaGamePgn(request)
			};

			const db = await options.db();
			const tx = db.transaction('maia_games', 'readwrite');
			const existing = await tx.store.index('client_game_id').get(request.client_game_id);
			if (existing) {
				await tx.done;
				return existing;
			}
			// `id` diisi autoIncrement; tipe store menuntutnya, jadi dikosongkan lewat cast.
			const id = await tx.store.add(fresh as StoredMaiaGame);
			await tx.done;
			return { ...fresh, id };
		},

		/** Partai tercatat dengan `id` itu; `MaiaGameNotFoundError` bila tidak ada. */
		get: async (id: number): Promise<MaiaGameRecord> => {
			const db = await options.db();
			const game = await db.get('maia_games', id);
			if (!game) throw new MaiaGameNotFoundError();
			return game;
		},

		/** Semua partai yang tercatat, yang terbaru dulu. */
		list: async (): Promise<MaiaGameRecord[]> => {
			const db = await options.db();
			return (await db.getAll('maia_games')).sort((a, b) => b.id - a.id);
		}
	};
}

export type LocalMaiaGamesApi = ReturnType<typeof createLocalMaiaGamesApi>;
