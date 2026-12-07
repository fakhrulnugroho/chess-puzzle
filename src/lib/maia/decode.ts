import { indexToUci, mirrorUci } from './encode.ts';

export type MovePrediction = {
	/** Langkah dalam koordinat papan asli (sudah dicerminkan balik bila giliran hitam). */
	uci: string;
	/** Peluang langkah ini dipilih manusia pada Elo yang diminta, 0–1. */
	probability: number;
};

export type ValuePrediction = {
	/** Peluang menang, remis, dan kalah bagi pihak yang sedang giliran. */
	win: number;
	draw: number;
	loss: number;
	/** Skor harapan putih, `menang + ½ remis`, dari sudut pandang putih. */
	whiteScore: number;
};

/**
 * Ubah `logits_move` menjadi peluang langkah. Softmax hanya dihitung atas langkah legal,
 * sehingga langkah ilegal tidak pernah muncul. Hasil diurutkan dari peluang terbesar.
 */
export function decodePolicy(
	logits: ArrayLike<number>,
	legal: readonly number[],
	mirrored: boolean
): MovePrediction[] {
	if (legal.length === 0) return [];
	const max = Math.max(...legal.map((index) => logits[index]));
	const weights = legal.map((index) => Math.exp(logits[index] - max));
	const sum = weights.reduce((total, weight) => total + weight, 0);

	return legal
		.map((index, i) => {
			const uci = indexToUci(index);
			return { uci: mirrored ? mirrorUci(uci) : uci, probability: weights[i] / sum };
		})
		.sort((a, b) => b.probability - a.probability);
}

/** Ubah `logits_value` (urutan kalah, remis, menang bagi pihak yang giliran) menjadi peluang. */
export function decodeValue(logits: ArrayLike<number>, mirrored: boolean): ValuePrediction {
	const max = Math.max(logits[0], logits[1], logits[2]);
	const [loss, draw, win] = [0, 1, 2].map((i) => Math.exp(logits[i] - max));
	const sum = loss + draw + win;
	const sideScore = (win + 0.5 * draw) / sum;
	return {
		win: win / sum,
		draw: draw / sum,
		loss: loss / sum,
		whiteScore: mirrored ? 1 - sideScore : sideScore
	};
}
