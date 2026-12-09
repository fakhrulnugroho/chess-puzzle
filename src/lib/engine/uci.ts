// Protokol UCI Stockfish untuk analisis partai: membaca skor dari baris `info` dan langkah dari
// `bestmove`. Tanpa I/O.

import type { EngineEval } from '#lib/api/ranked.ts';

/** Skor satu baris `info`, dari sudut pihak yang giliran. */
export interface ScoreInfo {
	score: EngineEval;
	/** Skor batas (`upperbound`/`lowerbound`), bukan nilai pasti. */
	bound: boolean;
}

/**
 * Skor dari baris `info`, atau `null` bila baris itu tidak membawa skor (mis. `currmove` dan
 * `info string`). Skor batas ikut dibaca: di bawah batas node, baris terakhir sebelum `bestmove`
 * sering berupa batas, dan itulah skor yang dipakai (sama dengan analisis di api).
 */
export function parseScore(line: string): ScoreInfo | null {
	const tokens = line.trim().split(/\s+/);
	if (tokens[0] !== 'info' || tokens[1] === 'string') return null;
	const at = tokens.indexOf('score');
	if (at < 0) return null;
	const kind = tokens[at + 1];
	const value = Number(tokens[at + 2]);
	if ((kind !== 'cp' && kind !== 'mate') || !Number.isInteger(value)) return null;
	const pv = tokens.indexOf('pv');
	const head = pv < 0 ? tokens : tokens.slice(0, pv);
	const bound = head.includes('upperbound') || head.includes('lowerbound');
	// `|| 0` mengubah -0 menjadi 0.
	return { score: kind === 'cp' ? { cp: value || 0 } : { mate: value || 0 }, bound };
}

/**
 * Langkah dari baris `bestmove`: `''` bila pihak yang giliran tidak punya langkah
 * (`bestmove (none)`), dan `null` bila baris itu bukan `bestmove`.
 */
export function parseBestMove(line: string): string | null {
	const tokens = line.trim().split(/\s+/);
	if (tokens[0] !== 'bestmove') return null;
	const move = tokens[1];
	return move && move !== '(none)' ? move : '';
}

/**
 * Skor dari sudut putih untuk posisi sesudah `ply` langkah: engine melapor dari sudut pihak yang
 * giliran, yaitu hitam sesudah ply ganjil.
 */
export function whiteEval(score: EngineEval, ply: number): EngineEval {
	if (ply % 2 === 0) return score;
	return score.cp !== undefined ? { cp: -score.cp || 0 } : { mate: -(score.mate ?? 0) || 0 };
}
