import { SQUARES, type Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, Dests, FEN, Key } from 'chessground/types';

/** Bidak tujuan promosi, urut dari yang paling sering dipilih. */
export const PROMOTION_PIECES = ['q', 'r', 'b', 'n'] as const satisfies readonly PieceSymbol[];
export type PromotionPiece = (typeof PROMOTION_PIECES)[number];

/** Posisi yang ditampilkan papan. Objek baru memaksa papan menyesuaikan diri. */
export type BoardPosition = {
	fen: FEN;
	turnColor: Color;
	check: boolean;
	lastMove?: Key[];
	dests: Dests;
};

export type DrawReason = 'insufficient' | 'threefold' | 'fifty-moves';

export type GameStatus =
	| { kind: 'playing'; turn: Color; check: boolean }
	| { kind: 'checkmate'; winner: Color }
	| { kind: 'stalemate' }
	| { kind: 'draw'; reason: DrawReason };

const SIDE_LABEL: Record<Color, string> = { white: 'Putih', black: 'Hitam' };

const DRAW_LABEL: Record<DrawReason, string> = {
	insufficient: 'Remis: material tidak cukup',
	threefold: 'Remis: posisi berulang tiga kali',
	'fifty-moves': 'Remis: aturan 50 langkah'
};

/** Giliran chess.js (`w`/`b`) dalam bentuk warna chessground. */
export function turnColor(chess: Chess): Color {
	return chess.turn() === 'w' ? 'white' : 'black';
}

/**
 * Petak papan dari key chessground. Key `a0` dipakai chessground untuk bidak di luar
 * papan, jadi tidak pernah menjadi petak sah.
 */
export function toSquare(key: Key): Square | null {
	return (SQUARES as string[]).includes(key) ? (key as Square) : null;
}

/** Semua langkah legal posisi sekarang, dikelompokkan per petak asal untuk chessground. */
export function toDests(chess: Chess): Dests {
	const dests: Dests = new Map();
	for (const move of chess.moves({ verbose: true })) {
		const targets = dests.get(move.from);
		if (targets) targets.push(move.to);
		else dests.set(move.from, [move.to]);
	}
	return dests;
}

/** Benar bila langkah legal dari `from` ke `to` adalah promosi pion. */
export function isPromotion(chess: Chess, from: Square, to: Square): boolean {
	return chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.isPromotion());
}

/** Langkah terakhir yang dimainkan, atau `undefined` bila belum ada langkah sejak posisi dimuat. */
export function lastPlayedMove(chess: Chess): Move | undefined {
	return chess.history({ verbose: true }).at(-1);
}

/** Petak asal dan tujuan langkah terakhir, untuk disorot di papan. */
export function lastMove(chess: Chess): [Square, Square] | undefined {
	const move = lastPlayedMove(chess);
	return move ? [move.from, move.to] : undefined;
}

/** Potret posisi chess.js dalam bentuk yang dipahami papan chessground. */
export function toBoardPosition(chess: Chess): BoardPosition {
	return {
		fen: chess.fen(),
		turnColor: turnColor(chess),
		check: chess.inCheck(),
		lastMove: lastMove(chess),
		dests: toDests(chess)
	};
}

export function gameStatus(chess: Chess): GameStatus {
	if (chess.isCheckmate()) {
		// Pihak yang sedang giliran adalah yang terkena skakmat.
		return { kind: 'checkmate', winner: turnColor(chess) === 'white' ? 'black' : 'white' };
	}
	if (chess.isStalemate()) return { kind: 'stalemate' };
	if (chess.isInsufficientMaterial()) return { kind: 'draw', reason: 'insufficient' };
	if (chess.isThreefoldRepetition()) return { kind: 'draw', reason: 'threefold' };
	if (chess.isDrawByFiftyMoves()) return { kind: 'draw', reason: 'fifty-moves' };
	return { kind: 'playing', turn: turnColor(chess), check: chess.inCheck() };
}

export function isGameOver(status: GameStatus): boolean {
	return status.kind !== 'playing';
}

export function statusText(status: GameStatus): string {
	switch (status.kind) {
		case 'playing':
			return status.check
				? `Skak! Giliran ${SIDE_LABEL[status.turn].toLowerCase()}`
				: `Giliran ${SIDE_LABEL[status.turn].toLowerCase()}`;
		case 'checkmate':
			return `Skakmat, ${SIDE_LABEL[status.winner].toLowerCase()} menang`;
		case 'stalemate':
			return 'Remis: stalemate';
		case 'draw':
			return DRAW_LABEL[status.reason];
	}
}
