// Partai Ranked yang sedang dimainkan di perangkat ini. Disimpan terpisah dari partai Lawan Maia
// biasa (`skaq:maia-game`) agar keduanya tidak saling menimpa. Langkah baru dicatat ke IndexedDB
// saat game selesai, jadi selama itu partainya hanya ada di sini.

import {
	finishProblem,
	type FinishRankedGameRequest,
	type RankedGameResult,
	type RankedGameTermination
} from '#lib/api/ranked.ts';
import { restoreGame, serializeGame, type GameState } from '#lib/chess/saved-game.ts';

/** Kunci localStorage partai Ranked yang sedang berjalan. */
export const RANKED_GAME_KEY = 'skaq:ranked-game';

const VERSION = 1;

export type RankedGameRecord = {
	challengeId: number;
	gameNumber: number;
	game: GameState;
	/**
	 * Hasil yang sudah ditetapkan di perangkat tetapi belum tercatat, mis. menyerah lalu aplikasi
	 * ditutup sebelum IndexedDB selesai menyimpan. Finish aman diulang dengan hasil sama.
	 */
	pendingFinish: FinishRankedGameRequest | null;
};

type SavedRankedGame = {
	version: number;
	challengeId: number;
	gameNumber: number;
	/** Partai dalam format `serializeGame`. */
	game: string;
	pendingFinish: FinishRankedGameRequest | null;
};

export function serializeRankedGame(value: RankedGameRecord): string {
	const saved: SavedRankedGame = {
		version: VERSION,
		challengeId: value.challengeId,
		gameNumber: value.gameNumber,
		game: serializeGame(value.game),
		pendingFinish: value.pendingFinish
	};
	return JSON.stringify(saved);
}

/** Pulihkan partai Ranked tersimpan; data rusak atau partai yang tidak bisa dipulihkan → `null`. */
export function restoreRankedGame(raw: string | null, now = Date.now()): RankedGameRecord | null {
	if (!raw) return null;
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof data !== 'object' || data === null) return null;
	const value = data as Record<string, unknown>;
	const valid =
		value.version === VERSION &&
		isPositiveInt(value.challengeId) &&
		isPositiveInt(value.gameNumber) &&
		typeof value.game === 'string';
	if (!valid) return null;

	const game = restoreGame(value.game as string, now);
	if (!game) return null;
	const pendingFinish = value.pendingFinish === null ? null : parseFinish(value.pendingFinish);
	if (pendingFinish === undefined) return null;

	return {
		challengeId: value.challengeId as number,
		gameNumber: value.gameNumber as number,
		game,
		pendingFinish
	};
}

function isPositiveInt(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Body finish tersimpan, atau `undefined` bila bentuknya tidak sah. */
function parseFinish(value: unknown): FinishRankedGameRequest | undefined {
	if (typeof value !== 'object' || value === null) return undefined;
	const body = value as Record<string, unknown>;
	const request: FinishRankedGameRequest = {
		result: body.result as RankedGameResult,
		termination: body.termination as RankedGameTermination,
		moves: body.moves as string[],
		move_times_ms: body.move_times_ms as number[]
	};
	return finishProblem(request) === null ? request : undefined;
}

/** Partai Ranked di localStorage perangkat ini, atau `null` bila tidak ada atau tidak terbaca. */
export function loadRankedGame(): RankedGameRecord | null {
	try {
		return restoreRankedGame(localStorage.getItem(RANKED_GAME_KEY));
	} catch {
		return null;
	}
}

/** Simpan partai Ranked; `null` menghapusnya. Penyimpanan yang ditolak (mis. mode privat) diabaikan. */
export function storeRankedGame(value: RankedGameRecord | null) {
	try {
		if (value === null) localStorage.removeItem(RANKED_GAME_KEY);
		else localStorage.setItem(RANKED_GAME_KEY, serializeRankedGame(value));
	} catch {
		// abaikan
	}
}
