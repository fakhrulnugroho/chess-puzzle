import type { Chess, PieceSymbol } from 'chess.js';
import type { Color } from 'chessground/types';

/** Nilai material bidak menurut hitungan umum; raja tidak dihitung. */
export const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Urutan tampilan bidak yang dimakan: dari yang paling murah. */
const DISPLAY_ORDER: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q'];

export type MaterialSummary = {
	/** Bidak lawan yang sudah dimakan tiap warna, urut dari pion ke menteri. */
	captured: Record<Color, PieceSymbol[]>;
	/** Keunggulan material dalam poin; positif hanya di pihak yang unggul, selain itu 0. */
	advantage: Record<Color, number>;
};

/**
 * Ringkasan material partai. Bidak yang dimakan diambil dari riwayat langkah, sehingga pion
 * yang promosi tidak terbaca dimakan. Keunggulan dihitung dari bidak di papan sekarang, sehingga
 * promosi ikut menambah poin.
 */
export function materialSummary(chess: Chess): MaterialSummary {
	const captured: Record<Color, PieceSymbol[]> = { white: [], black: [] };
	for (const move of chess.history({ verbose: true })) {
		if (move.captured) captured[move.color === 'w' ? 'white' : 'black'].push(move.captured);
	}
	for (const pieces of Object.values(captured)) {
		pieces.sort((a, b) => DISPLAY_ORDER.indexOf(a) - DISPLAY_ORDER.indexOf(b));
	}

	let balance = 0; // Putih dikurangi Hitam.
	for (const row of chess.board()) {
		for (const square of row) {
			if (square) balance += (square.color === 'w' ? 1 : -1) * PIECE_VALUES[square.type];
		}
	}

	return {
		captured,
		advantage: { white: Math.max(0, balance), black: Math.max(0, -balance) }
	};
}
