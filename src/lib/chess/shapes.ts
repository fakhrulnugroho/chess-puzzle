import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';

const UCI = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

/** Panah hijau untuk langkah UCI berikutnya di garis terbaik; kosong bila tidak ada. */
export function bestMoveShapes(uci: string | undefined): DrawShape[] {
	const match = uci === undefined ? null : UCI.exec(uci);
	return match ? [{ orig: match[1] as Key, dest: match[2] as Key, brush: 'green' }] : [];
}
