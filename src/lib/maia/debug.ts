import type { MovePrediction } from './decode.ts';
import type { MoveDraw } from './play.ts';

/*
 * Bentuk baris log keputusan Maia untuk `console.table`, dipakai hanya saat dev untuk menelusuri
 * cara kerja inference dan undian langkah.
 */

/** Banyaknya langkah teratas yang ditampilkan dari sebaran peluang. */
export const PREDICTION_ROWS = 8;

export type PredictionRow = { uci: string; peluang: string };

export type DrawRow = PredictionRow & { bobot: string; terpilih: string };

/** Angka 0–1 sebagai persen dengan satu desimal, mis. `42.0%`. */
export function percent(value: number): string {
	return `${(value * 100).toFixed(1)}%`;
}

/** Langkah teratas dari prediksi Maia beserta peluangnya. */
export function predictionRows(
	moves: readonly MovePrediction[],
	limit: number = PREDICTION_ROWS
): PredictionRow[] {
	return moves
		.slice(0, limit)
		.map((move) => ({ uci: move.uci, peluang: percent(move.probability) }));
}

/** Langkah yang ikut diundi: peluang asli, bobot sesudah temperature, dan penanda pilihan. */
export function drawRows(draw: MoveDraw): DrawRow[] {
	return draw.kept.map((move, i) => ({
		uci: move.uci,
		peluang: percent(move.probability),
		bobot: percent(draw.weights[i]),
		terpilih: move.uci === draw.uci ? '✓' : ''
	}));
}
