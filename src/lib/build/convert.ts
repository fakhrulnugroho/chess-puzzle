// Konversi satu baris dump Lichess jadi puzzle: langkah pertama lawan dimainkan supaya yang jalan di
// FEN hasil adalah pemain, lalu semua langkah sisanya diputar ulang dan harus legal.

import { Chess } from 'chess.js';
import { PUZZLE_ID_PREFIX } from './config.ts';
import { fields } from './row.ts';

/** Puzzle hasil konversi: `moves` adalah langkah UCI pemain dan lawan sesudah langkah pertama. */
export interface ConvertedPuzzle {
	id: string;
	fen: string;
	moves: string[];
	difficulty: number;
	rating: number;
}

/** Puzzle yang tidak bisa dikonversi: FEN rusak, langkah ilegal, atau solusi terlalu pendek. */
export class ConvertError extends Error {
	constructor(message: string, cause?: unknown) {
		super(message, { cause });
		this.name = 'ConvertError';
	}
}

const UCI = /^([a-h][1-8])([a-h][1-8])([qrbn]?)$/;

/** FEN dengan 6 field; 4 field dilengkapi penghitung langkah, nomor langkah 0 jadi 1. */
function normalizeFen(fen: string): string {
	const parts = fields(fen);
	if (parts.length === 4) parts.push('0', '1');
	if (parts.length !== 6) throw new ConvertError(`FEN harus 4 atau 6 field, dapat ${parts.length}`);
	if (parts[5] === '0') parts[5] = '1';
	return parts.join(' ');
}

/** Mainkan langkah UCI yang legal; hasilnya langkah dari chess.js. */
function play(game: Chess, uci: string) {
	const match = UCI.exec(uci.toLowerCase());
	if (!match) throw new ConvertError(`langkah "${uci}" bukan notasi UCI`);
	try {
		return game.move({ from: match[1], to: match[2], promotion: match[3] || undefined });
	} catch (error) {
		throw new ConvertError(`langkah "${uci}" tidak legal di ${game.fen()}`, error);
	}
}

/**
 * Mengubah satu baris dump jadi puzzle. Di dump, `fen` adalah posisi sebelum langkah lawan dan
 * `moves[0]` adalah langkah itu. ID-nya `lichess:<PuzzleId>`.
 */
export function convertLichessPuzzle(
	id: string,
	fen: string,
	moves: string[],
	difficulty: number,
	rating: number
): ConvertedPuzzle {
	if (!id) throw new ConvertError('PuzzleId kosong');
	if (moves.length < 2) {
		throw new ConvertError(
			`perlu langkah lawan dan sedikitnya satu langkah pemain, dapat ${moves.length} langkah`
		);
	}
	let game: Chess;
	try {
		game = new Chess(normalizeFen(fen));
	} catch (error) {
		if (error instanceof ConvertError) throw error;
		throw new ConvertError(`FEN tidak sah: ${(error as Error).message}`, error);
	}

	const first = play(game, moves[0]);
	// Kotak en passant ditulis tiap kali lawan baru mendorong pion dua langkah, juga bila tidak ada
	// pion yang bisa menangkapnya. chess.js hanya menulisnya bila tangkapan itu legal, dan data yang
	// sudah ada memakai aturan pertama, jadi field itu dihitung dari langkahnya.
	const start = game.fen().split(' ');
	start[3] = first.flags.includes('b') ? `${first.from[0]}${first.color === 'w' ? '3' : '6'}` : '-';

	const line = moves.slice(1).map((uci) => {
		const move = play(game, uci);
		return `${move.from}${move.to}${move.promotion ?? ''}`;
	});

	return { id: `${PUZZLE_ID_PREFIX}${id}`, fen: start.join(' '), moves: line, difficulty, rating };
}
