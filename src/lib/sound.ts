// Logika murni untuk suara dan getar. State dan pemutarnya ada di sound.svelte.ts.
import type { Move } from 'chess.js';
import type { Color } from 'chessground/types';
import { LOW_TIME_MS } from './chess/clock.ts';

/** Kunci localStorage: suara dan getar dimatikan pengguna ('0'). */
export const SOUND_ENABLED_KEY = 'chess-coach:sound';

/** Nama suara; berkasnya `static/sounds/<nama>.ogg` (sumber dan lisensi di LICENSE.txt). */
export const SOUND_NAMES = [
	'move',
	'capture',
	'check',
	'promote',
	'win',
	'loss',
	'draw',
	'low-time',
	'error',
	'solved'
] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

/** Pola getar per event (ms, selang-seling getar dan jeda). */
export const VIBRATION = {
	check: 40,
	end: [80, 60, 80],
	lowTime: [100, 80, 100],
	error: [60, 40, 60],
	solved: 80
} as const satisfies Record<string, number | readonly number[]>;

/** Suara dan getar aktif kecuali pengguna pernah mematikannya. */
export function parseSoundEnabled(raw: string | null): boolean {
	return raw !== '0';
}

/**
 * Suara untuk satu langkah. Langkah bisa sekaligus makan, promosi, dan skak, jadi diambil satu
 * menurut prioritas: skak, promosi, makan, lalu langkah biasa (termasuk rokade). Akhir partai
 * ditentukan pemanggil lewat `endSound`, karena butuh tahu sisi pemain.
 */
export function moveSound(move: Move): SoundName {
	if (move.san.endsWith('+') || move.san.endsWith('#')) return 'check';
	if (move.isPromotion()) return 'promote';
	// isCapture() di chess.js tidak mencakup en passant.
	if (move.isCapture() || move.isEnPassant()) return 'capture';
	return 'move';
}

/** Suara akhir partai dilihat dari sisi pemain; `winner` null berarti remis. */
export function endSound(winner: Color | null, playerColor: Color): SoundName {
	if (winner === null) return 'draw';
	return winner === playerColor ? 'win' : 'loss';
}

/** Benar saat sisa waktu baru saja turun melewati ambang waktu menipis. */
export function crossedLowTime(previousMs: number, nextMs: number): boolean {
	return previousMs >= LOW_TIME_MS && nextMs < LOW_TIME_MS;
}
