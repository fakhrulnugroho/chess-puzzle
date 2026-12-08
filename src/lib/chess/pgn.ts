// PGN partai melawan Maia, dibentuk dari langkah UCI yang tersimpan. Dipakai main bebas dan Ranked
// agar partai bisa dibuka di aplikasi lain (mis. Lichess, Lucas Chess).

import { Chess } from 'chess.js';
import type { Color } from 'chessground/types';
import type { TimeControl } from './clock.ts';
import type { GameResult, GameTermination } from './ending.ts';

/** Nama pemain di tag `White`/`Black`; aplikasi tidak mengenal nama pengguna. */
export const PLAYER_NAME = 'Pemain';

export type PgnInput = {
	/** Tag `Event`, mis. `Skaq+ Lawan Maia`. */
	event: string;
	/** Tag `Round`, mis. nomor game Ranked; bawaannya `-`. */
	round?: string;
	playerColor: Color;
	/** Rating pemain (Ranked); `null` bila tidak ada. */
	playerElo: number | null;
	maiaElo: number;
	/** `null` untuk partai tanpa batas waktu. */
	timeControl: TimeControl | null;
	/** `null` bila partai belum berakhir. */
	result: GameResult | null;
	termination: GameTermination | null;
	/** UCI dari posisi awal. */
	moves: readonly string[];
	/** Lama tiap ply dalam ms, sejajar dengan `moves`; dipakai untuk komentar `[%clk]`. */
	moveTimesMs: readonly number[];
	/** Awal partai, ISO 8601. */
	startedAt: string;
};

const TERMINATION_TAGS: Record<GameTermination, string> = {
	checkmate: 'Normal',
	resign: 'Normal',
	stalemate: 'Normal',
	threefold: 'Normal',
	insufficient_material: 'Normal',
	fifty_move: 'Normal',
	timeout: 'Time forfeit',
	timeout_insufficient: 'Time forfeit',
	abandoned: 'Abandoned'
};

/** Hasil PGN (`1-0`, `0-1`, `1/2-1/2`, `*`) dari hasil sudut pandang pemain. */
export function pgnResult(result: GameResult | null, playerColor: Color): string {
	if (result === null) return '*';
	if (result === 'draw') return '1/2-1/2';
	const whiteWon = (result === 'win') === (playerColor === 'white');
	return whiteWon ? '1-0' : '0-1';
}

/** Tag `TimeControl` PGN: `detik+detik`, atau `-` untuk partai tanpa batas waktu. */
export function pgnTimeControl(timeControl: TimeControl | null): string {
	if (!timeControl) return '-';
	return `${timeControl.initialMs / 1000}+${timeControl.incrementMs / 1000}`;
}

/** Jam untuk komentar `[%clk]`: `h:mm:ss`, dibulatkan ke atas seperti tampilan jam. */
export function formatClk(ms: number): string {
	const seconds = Math.ceil(Math.max(0, ms) / 1000);
	const pad = (value: number) => String(value).padStart(2, '0');
	return `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

function pgnDate(iso: string): { date: string; time: string } | null {
	const at = new Date(iso);
	if (Number.isNaN(at.getTime())) return null;
	const pad = (value: number) => String(value).padStart(2, '0');
	return {
		date: `${at.getUTCFullYear()}.${pad(at.getUTCMonth() + 1)}.${pad(at.getUTCDate())}`,
		time: `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}:${pad(at.getUTCSeconds())}`
	};
}

/**
 * Sisa jam pihak yang melangkah sesudah tiap ply, mengikuti `pressClock`: langkah pertama putih
 * tidak memotong waktu dan tidak mendapat increment.
 */
function clocksAfterMoves(timeControl: TimeControl, moveTimesMs: readonly number[]): number[] {
	const remaining = { white: timeControl.initialMs, black: timeControl.initialMs };
	return moveTimesMs.map((ms, ply) => {
		const mover: Color = ply % 2 === 0 ? 'white' : 'black';
		if (ply > 0) {
			remaining[mover] = Math.max(0, remaining[mover] - ms) + timeControl.incrementMs;
		}
		return remaining[mover];
	});
}

/**
 * PGN lengkap dengan tag dan, untuk partai berjam, komentar `[%clk]` tiap langkah. Tanggal dan
 * jam ditulis dalam UTC. `null` bila ada langkah yang tidak bisa dimainkan.
 */
export function buildPgn(input: PgnInput): string | null {
	const chess = new Chess();
	const withClock =
		input.timeControl !== null &&
		input.moveTimesMs.length === input.moves.length &&
		input.moveTimesMs.some((ms) => ms > 0);
	const clocks =
		withClock && input.timeControl ? clocksAfterMoves(input.timeControl, input.moveTimesMs) : [];

	for (const [ply, uci] of input.moves.entries()) {
		try {
			chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
		} catch {
			return null;
		}
		if (withClock) chess.setComment(`[%clk ${formatClk(clocks[ply])}]`);
	}

	const maia = `Maia ${input.maiaElo}`;
	const white = input.playerColor === 'white';
	const result = pgnResult(input.result, input.playerColor);
	const started = pgnDate(input.startedAt);
	chess.setHeader('Event', input.event);
	chess.setHeader('Site', 'Skaq+');
	chess.setHeader('Date', started?.date ?? '????.??.??');
	chess.setHeader('Round', input.round ?? '-');
	chess.setHeader('White', white ? PLAYER_NAME : maia);
	chess.setHeader('Black', white ? maia : PLAYER_NAME);
	chess.setHeader('Result', result);
	if (started) {
		chess.setHeader('UTCDate', started.date);
		chess.setHeader('UTCTime', started.time);
	}
	const playerElo = input.playerElo === null ? '?' : String(input.playerElo);
	chess.setHeader('WhiteElo', white ? playerElo : String(input.maiaElo));
	chess.setHeader('BlackElo', white ? String(input.maiaElo) : playerElo);
	chess.setHeader('TimeControl', pgnTimeControl(input.timeControl));
	chess.setHeader(
		'Termination',
		input.termination ? TERMINATION_TAGS[input.termination] : 'Unterminated'
	);

	// Tanpa langkah, chess.js menulis hasil di baris tag; PGN butuh baris kosong sebelum movetext.
	return chess.pgn().replace(/\]\n (\S+)$/, ']\n\n$1');
}
