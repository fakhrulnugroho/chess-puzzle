// Putar ulang partai dari PGN tersimpan: posisi tiap ply untuk papan yang hanya dilihat, tanpa
// analisis. Tanpa I/O.

import { Chess } from 'chess.js';
import { materialSummary, type MaterialSummary } from './material.ts';
import { toBoardPosition, type BoardPosition } from './rules.ts';

/** Satu posisi dalam replay. */
export interface ReplayPly {
	/** Posisi untuk papan yang hanya dilihat: tanpa langkah legal. */
	position: BoardPosition;
	/** Bidak yang sudah dimakan dan keunggulan material sampai posisi ini. */
	material: MaterialSummary;
}

export interface Replay {
	/** Langkah dalam notasi SAN, urut dari ply pertama. */
	sans: string[];
	/** `plies[0]` posisi awal, `plies[n]` posisi sesudah langkah ke-n. */
	plies: ReplayPly[];
}

/** Semua posisi partai dalam PGN; `null` bila PGN tidak terbaca. */
export function parseReplay(pgn: string): Replay | null {
	const loaded = new Chess();
	try {
		loaded.loadPgn(pgn);
	} catch {
		return null;
	}
	const moves = loaded.history({ verbose: true });

	// Dimainkan ulang dari posisi awal PGN (tag `FEN` bila ada), agar riwayat tiap posisi ikut
	// terbentuk untuk sorotan langkah terakhir dan hitungan bidak yang dimakan.
	const chess = new Chess(moves[0]?.before ?? loaded.fen());
	const snapshot = (): ReplayPly => ({
		position: { ...toBoardPosition(chess), dests: new Map() },
		material: materialSummary(chess)
	});
	const plies: ReplayPly[] = [snapshot()];
	for (const move of moves) {
		chess.move(move.san);
		plies.push(snapshot());
	}
	return { sans: moves.map((move) => move.san), plies };
}

/** Ply yang sah untuk replay dengan `last` langkah: dibatasi ke `0..last`. */
export function clampPly(ply: number, last: number): number {
	return Math.min(Math.max(0, Math.trunc(ply)), Math.max(0, last));
}

/** Label posisi sesudah ply ke-`ply` (dari 1), mis. `12. Nf3` atau `12… Nf3`; `null` di awal. */
export function plyLabel(ply: number, san: string | undefined): string | null {
	if (ply < 1 || !san) return null;
	const number = Math.ceil(ply / 2);
	return ply % 2 === 1 ? `${number}. ${san}` : `${number}… ${san}`;
}
