import { Chess } from 'chess.js';

/**
 * Encoding input Maia-3, mengikuti `tensor.ts` milik CSSLab/maia-platform-frontend.
 *
 * - Papan selalu dilihat dari sisi putih: bila giliran hitam, FEN dicerminkan lebih dulu.
 * - Token berbentuk (64, 12): petak a1 = 0, b1 = 1, …, h8 = 63; kanal bidak berurutan
 *   P N B R Q K p n b r q k. Nilainya disimpan di `tokens[petak * 12 + kanal]`.
 * - Vocab langkah berisi 4352 entri: 4096 pasangan petak (`asal * 64 + tujuan`) lalu 256
 *   promosi baris 7 → 8 (`4096 + (fileAsal * 8 + fileTujuan) * 4 + q/r/b/n`). Rumus ini
 *   identik dengan `all_moves_maia3.json` upstream untuk seluruh entri.
 */

export const MOVE_COUNT = 4352;
export const BOARD_TOKENS = 64 * 12;

const FILES = 'abcdefgh';
const PIECE_CHANNELS = 'PNBRQKpnbrqk';
const PROMOTIONS = 'qrbn';
const PAIR_MOVES = 64 * 64;
const UCI_PATTERN = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

export type EncodedPosition = {
	/** Input `tokens` untuk satu posisi (64 × 12, sudah dicerminkan bila giliran hitam). */
	tokens: Float32Array;
	/** Indeks vocab dari semua langkah legal, dalam koordinat posisi yang sudah dicerminkan. */
	legal: number[];
	/** Benar bila giliran hitam, sehingga langkah hasil model harus dicerminkan balik. */
	mirrored: boolean;
};

function squareIndex(square: string): number {
	return (Number(square[1]) - 1) * 8 + FILES.indexOf(square[0]);
}

function squareName(index: number): string {
	return `${FILES[index % 8]}${Math.floor(index / 8) + 1}`;
}

/** Indeks vocab Maia-3 untuk langkah UCI, atau `undefined` bila tidak ada di vocab. */
export function moveIndex(uci: string): number | undefined {
	const match = UCI_PATTERN.exec(uci);
	if (!match) return undefined;
	const [, from, to, promotion] = match;
	if (!promotion) return squareIndex(from) * 64 + squareIndex(to);
	if (from[1] !== '7' || to[1] !== '8') return undefined;
	const pair = FILES.indexOf(from[0]) * 8 + FILES.indexOf(to[0]);
	return PAIR_MOVES + pair * 4 + PROMOTIONS.indexOf(promotion);
}

/** Kebalikan `moveIndex`: indeks vocab ke langkah UCI. */
export function indexToUci(index: number): string {
	if (!Number.isInteger(index) || index < 0 || index >= MOVE_COUNT) {
		throw new RangeError(`Indeks vocab di luar jangkauan: ${index}`);
	}
	if (index < PAIR_MOVES) return squareName(Math.floor(index / 64)) + squareName(index % 64);
	const offset = index - PAIR_MOVES;
	const pair = Math.floor(offset / 4);
	const fromFile = FILES[Math.floor(pair / 8)];
	const toFile = FILES[pair % 8];
	return `${fromFile}7${toFile}8${PROMOTIONS[offset % 4]}`;
}

/** Cermin vertikal sebuah petak: file tetap, baris r menjadi 9 − r. */
export function mirrorSquare(square: string): string {
	return `${square[0]}${9 - Number(square[1])}`;
}

/** Cermin vertikal langkah UCI; bidak promosi tidak berubah. */
export function mirrorUci(uci: string): string {
	return mirrorSquare(uci.slice(0, 2)) + mirrorSquare(uci.slice(2, 4)) + uci.slice(4);
}

function swapCase(text: string): string {
	return text.replace(/[a-z]/gi, (c) =>
		c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()
	);
}

function mirrorCastling(castling: string): string {
	if (castling === '-') return '-';
	const swapped = new Set(swapCase(castling));
	const result = ['K', 'Q', 'k', 'q'].filter((right) => swapped.has(right)).join('');
	return result || '-';
}

/**
 * Cermin FEN secara vertikal sekaligus menukar warna bidak: urutan baris dibalik, giliran,
 * hak rokade, dan petak en passant ikut dicerminkan. Hitungan langkah tidak berubah.
 */
export function mirrorFen(fen: string): string {
	const [placement, turn, castling, enPassant, halfmove, fullmove] = fen.split(' ');
	const mirroredPlacement = placement.split('/').reverse().map(swapCase).join('/');
	const mirroredTurn = turn === 'w' ? 'b' : 'w';
	const mirroredEnPassant = enPassant === '-' ? '-' : mirrorSquare(enPassant);
	return [
		mirroredPlacement,
		mirroredTurn,
		mirrorCastling(castling),
		mirroredEnPassant,
		halfmove,
		fullmove
	].join(' ');
}

/** Token (64 × 12) dari bagian penempatan bidak FEN, tanpa pencerminan. */
export function boardTokens(fen: string): Float32Array {
	const tokens = new Float32Array(BOARD_TOKENS);
	const ranks = fen.split(' ')[0].split('/');
	ranks.forEach((rankText, fenRow) => {
		// Baris pertama FEN adalah baris ke-8 papan.
		const rank = 7 - fenRow;
		let file = 0;
		for (const char of rankText) {
			const empty = Number(char);
			if (empty) {
				file += empty;
				continue;
			}
			const channel = PIECE_CHANNELS.indexOf(char);
			if (channel >= 0) tokens[(rank * 8 + file) * 12 + channel] = 1;
			file += 1;
		}
	});
	return tokens;
}

/** Siapkan input model dan daftar langkah legal untuk posisi FEN. */
export function encodePosition(fen: string): EncodedPosition {
	const original = new Chess(fen);
	const mirrored = original.turn() === 'b';
	const board = mirrored ? new Chess(mirrorFen(original.fen())) : original;

	const legal: number[] = [];
	for (const move of board.moves({ verbose: true })) {
		const index = moveIndex(move.from + move.to + (move.promotion ?? ''));
		if (index !== undefined) legal.push(index);
	}

	return { tokens: boardTokens(board.fen()), legal, mirrored };
}
