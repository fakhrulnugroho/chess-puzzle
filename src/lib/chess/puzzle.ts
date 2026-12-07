import { Chess, type Square } from 'chess.js';
import type { Color } from 'chessground/types';
import type { Puzzle, PuzzleVariation } from '#lib/api/puzzle.ts';
import { turnColor, type PromotionPiece } from './rules.ts';

export type PuzzleMove = { from: Square; to: Square; promotion?: PromotionPiece };

/** `player`: menunggu langkah user; `opponent`: balasan lawan belum dimainkan; `solved`: selesai. */
export type PuzzleState = 'player' | 'opponent' | 'solved';

/** Data puzzle tidak bisa dimainkan (FEN rusak atau langkah solusi ilegal). */
export class InvalidPuzzleError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'InvalidPuzzleError';
	}
}

/** Langkah UCI (`e2e4`, `e7e8q`) ke bentuk yang dipahami chess.js. */
export function parseUci(uci: string): PuzzleMove | null {
	const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci.toLowerCase());
	if (!match) return null;
	const [, from, to, promotion] = match;
	return { from: from as Square, to: to as Square, promotion: promotion as PromotionPiece };
}

export function toUci({
	from,
	to,
	promotion
}: {
	from: string;
	to: string;
	promotion?: string;
}): string {
	return `${from}${to}${promotion ?? ''}`;
}

/**
 * Penilai satu puzzle sesuai "Panduan menilai jawaban di klien" (api/docs/puzzle-api.md).
 * `line` dimulai dari main line dan bisa berganti ke jalur alternatif; indeks genap adalah
 * langkah pemain, indeks ganjil balasan lawan yang dimainkan lewat `playReply()`.
 */
export class PuzzleSession {
	readonly puzzle: Puzzle;
	readonly chess: Chess;
	readonly playerColor: Color;
	#line: string[];
	#ply = 0;
	/** `ply` pada data alternatif merujuk ke main line, jadi hanya dipakai selama belum menyimpang. */
	#onMainLine = true;

	constructor(puzzle: Puzzle) {
		let chess: Chess;
		try {
			chess = new Chess(puzzle.fen);
		} catch {
			throw new InvalidPuzzleError(`FEN tidak valid: ${puzzle.fen}`);
		}
		if (puzzle.moves.length === 0) throw new InvalidPuzzleError('Solusi kosong');
		assertPlayable(puzzle.fen, puzzle.moves);

		this.puzzle = puzzle;
		this.chess = chess;
		this.playerColor = turnColor(chess);
		this.#line = [...puzzle.moves];
	}

	get state(): PuzzleState {
		if (this.#ply >= this.#line.length) return 'solved';
		return this.#ply % 2 === 0 ? 'player' : 'opponent';
	}

	/** Jumlah langkah pemain yang sudah benar dan totalnya pada jalur yang sedang diikuti. */
	get progress(): { done: number; total: number } {
		return { done: Math.ceil(this.#ply / 2), total: Math.ceil(this.#line.length / 2) };
	}

	/**
	 * Nilai langkah user. Langkah benar dimainkan di papan; langkah salah tidak mengubah posisi.
	 * Sesudah langkah benar, cek `state` untuk tahu apakah lawan perlu membalas.
	 */
	play(move: PuzzleMove): 'correct' | 'wrong' {
		if (this.state !== 'player') return 'wrong';

		let uci: string;
		try {
			uci = toUci(this.chess.move(move));
		} catch {
			return 'wrong';
		}

		const ply = this.#ply;
		const alternative = this.#alternativeAt(ply, uci);
		if (uci === this.#line[ply]) {
			// Main line (atau jalur yang sedang diikuti) tetap berlaku.
		} else if (alternative) {
			this.#line = this.#line.slice(0, ply).concat(alternative.moves);
			this.#onMainLine = false;
		} else if (this.#isLastPlayerMove(ply) && this.chess.isCheckmate()) {
			// Puzzle mat sering punya lebih dari satu langkah mat di langkah terakhir.
			this.#line = this.#line.slice(0, ply).concat(uci);
			this.#onMainLine = false;
		} else {
			this.chess.undo();
			return 'wrong';
		}

		this.#ply = ply + 1;
		return 'correct';
	}

	/** Mainkan balasan lawan dari jalur yang sedang diikuti. */
	playReply(): void {
		if (this.state !== 'opponent') return;
		const move = parseUci(this.#line[this.#ply]);
		try {
			if (!move) throw new Error();
			this.chess.move(move);
		} catch {
			throw new InvalidPuzzleError(`Balasan lawan ilegal: ${this.#line[this.#ply]}`);
		}
		this.#ply += 1;
	}

	/** Kembali ke posisi awal dan main line. */
	reset(): void {
		this.chess.load(this.puzzle.fen);
		this.#line = [...this.puzzle.moves];
		this.#ply = 0;
		this.#onMainLine = true;
	}

	#alternativeAt(ply: number, uci: string): PuzzleVariation | undefined {
		// Alternatif di ply ganjil (balasan lawan) diabaikan: lawan selalu mengikuti jalur aktif.
		if (!this.#onMainLine || ply % 2 !== 0) return undefined;
		return this.puzzle.alternatives?.find(
			(alt) => alt.ply === ply && alt.moves[0]?.toLowerCase() === uci
		);
	}

	#isLastPlayerMove(ply: number): boolean {
		// Jalur bisa diakhiri balasan lawan (jumlah langkah genap); itu tetap langkah pemain terakhir.
		return ply + 2 >= this.#line.length;
	}
}

/** Pastikan main line bisa dimainkan dari FEN, agar data rusak ketahuan sebelum user mulai. */
function assertPlayable(fen: string, moves: string[]): void {
	const chess = new Chess(fen);
	for (const uci of moves) {
		const move = parseUci(uci);
		try {
			if (!move) throw new Error();
			chess.move(move);
		} catch {
			throw new InvalidPuzzleError(`Langkah solusi ilegal: ${uci}`);
		}
	}
}
