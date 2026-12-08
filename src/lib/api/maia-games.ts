// Tipe riwayat partai main bebas melawan Maia (`/main`), seluruhnya di perangkat. Bentuknya
// mengikuti game Ranked (snake_case), tanpa rating.

import type { Color } from 'chessground/types';
import type { GameResult, GameTermination } from '#lib/chess/ending.ts';

/** Partai main bebas yang sudah selesai. */
export interface MaiaGameRecord {
	id: number;
	/** Id partai di perangkat (`GameState.id`); kunci idempoten pencatatan. */
	client_game_id: string;
	player_color: Color;
	maia_elo: number;
	/** `null` keduanya untuk partai tanpa batas waktu. */
	initial_ms: number | null;
	increment_ms: number | null;
	result: GameResult;
	termination: GameTermination;
	/** UCI dari posisi awal, termasuk langkah Maia. */
	moves: string[];
	/** Lama tiap ply dalam ms, sejajar dengan `moves`. */
	move_times_ms: number[];
	/** PGN partai; `null` bila langkahnya tidak bisa dimainkan ulang. */
	pgn: string | null;
	started_at: string;
	ended_at: string;
}

/** Partai yang dicatat; `id` dan `pgn` diisi saat disimpan. */
export type RecordMaiaGameRequest = Omit<MaiaGameRecord, 'id' | 'pgn'>;
