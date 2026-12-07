import type { Chess } from 'chess.js';
import type { Color } from 'chessground/types';

/** Time control Fischer: waktu awal tiap pihak dan tambahan sesudah tiap langkah. */
export type TimeControl = { initialMs: number; incrementMs: number };

const MINUTE = 60_000;
const SECOND = 1_000;

/** Di bawah batas ini jam ditandai waktu tipis dan menampilkan sepersepuluh detik. */
export const LOW_TIME_MS = 10 * SECOND;

function preset(minutes: number, incrementSeconds: number): TimeControl {
	return { initialMs: minutes * MINUTE, incrementMs: incrementSeconds * SECOND };
}

/** Pilihan time control yang tersedia; tidak ada time control buatan sendiri. */
export const TIME_CONTROLS: readonly TimeControl[] = [
	preset(3, 2),
	preset(5, 0),
	preset(5, 3),
	preset(10, 0),
	preset(10, 5),
	preset(15, 10),
	preset(30, 0)
];

/** Label singkat, mis. `5+3`; `null` berarti partai tanpa batas waktu. */
export function timeControlLabel(timeControl: TimeControl | null): string {
	if (!timeControl) return 'Tanpa waktu';
	return `${timeControl.initialMs / MINUTE}+${timeControl.incrementMs / SECOND}`;
}

/** Preset yang sama dengan nilai ini, atau `undefined` bila bukan salah satu preset. */
export function findTimeControl(value: unknown): TimeControl | undefined {
	if (typeof value !== 'object' || value === null) return undefined;
	const { initialMs, incrementMs } = value as Record<string, unknown>;
	return TIME_CONTROLS.find((tc) => tc.initialMs === initialMs && tc.incrementMs === incrementMs);
}

/**
 * Keadaan jam catur. Sisa waktu `white`/`black` dihitung sampai saat giliran terakhir dimulai;
 * pihak `running` terus berkurang sejak timestamp `since` (milidetik `Date.now()`), termasuk
 * ketika aplikasi sedang ditinggal. `running` bernilai `null` sebelum langkah pertama putih
 * dan sesudah partai selesai.
 */
export type ClockState = {
	white: number;
	black: number;
	running: Color | null;
	since: number;
};

function opposite(color: Color): Color {
	return color === 'white' ? 'black' : 'white';
}

export function createClock(timeControl: TimeControl): ClockState {
	return {
		white: timeControl.initialMs,
		black: timeControl.initialMs,
		running: null,
		since: 0
	};
}

/** Sisa waktu `color` pada saat `now`, tidak pernah negatif. */
export function remainingMs(clock: ClockState, color: Color, now: number): number {
	if (clock.running !== color) return Math.max(0, clock[color]);
	return Math.max(0, clock[color] - Math.max(0, now - clock.since));
}

/**
 * Tekan jam sesudah `mover` melangkah: waktunya dipotong, increment ditambahkan, lalu jam lawan
 * berjalan. Langkah pertama putih tidak memotong waktu dan tidak mendapat increment; jam baru
 * mulai berjalan sesudahnya.
 */
export function pressClock(
	clock: ClockState,
	mover: Color,
	timeControl: TimeControl,
	now: number
): ClockState {
	const next = { ...clock, running: opposite(mover), since: now };
	if (clock.running === mover) {
		next[mover] = remainingMs(clock, mover, now) + timeControl.incrementMs;
	}
	return next;
}

/** Bekukan jam, mis. saat partai selesai. */
export function stopClock(clock: ClockState, now: number): ClockState {
	if (clock.running === null) return clock;
	return {
		...clock,
		[clock.running]: remainingMs(clock, clock.running, now),
		running: null,
		since: now
	};
}

/** Warna yang waktunya habis pada saat `now`, atau `null`. */
export function flaggedColor(clock: ClockState, now: number): Color | null {
	if (clock.running === null) return null;
	return remainingMs(clock, clock.running, now) <= 0 ? clock.running : null;
}

/**
 * Pemenang saat waktu `flagged` habis. Bila lawannya tinggal raja sendirian, ia tidak mungkin
 * memberi skakmat sehingga hasilnya remis (`null`).
 */
export function timeoutWinner(chess: Chess, flagged: Color): Color | null {
	const winner = opposite(flagged);
	const side = winner === 'white' ? 'w' : 'b';
	const pieces = chess
		.board()
		.flat()
		.filter((piece) => piece !== null && piece.color === side);
	return pieces.every((piece) => piece?.type === 'k') ? null : winner;
}

function pad2(value: number): string {
	return String(value).padStart(2, '0');
}

/** Format tampilan jam: `m:ss`, dan `0:ss.d` saat tersisa di bawah 10 detik. */
export function formatClock(ms: number): string {
	const clamped = Math.max(0, ms);
	if (clamped < LOW_TIME_MS) {
		const tenths = Math.ceil(clamped / 100);
		return `0:${pad2(Math.floor(tenths / 10))}.${tenths % 10}`;
	}
	const seconds = Math.ceil(clamped / SECOND);
	return `${Math.floor(seconds / 60)}:${pad2(seconds % 60)}`;
}
