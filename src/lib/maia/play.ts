import type { MovePrediction } from './decode.ts';

/** Level Maia yang bisa dipilih: Elo 600 sampai 2600, naik per 100. */
export const MAIA_LEVELS: readonly number[] = Array.from({ length: 21 }, (_, i) => 600 + i * 100);

/** Tingkat kesulitan main bebas. Untuk Elo tertentu, pemain diarahkan ke Ranked. */
export type Difficulty = 'easy' | 'medium' | 'hard';

/** Pilihan kesulitan main bebas, urut dari termudah; tiap Elo termasuk MAIA_LEVELS. */
export const DIFFICULTIES: readonly { id: Difficulty; label: string; elo: number }[] = [
	{ id: 'easy', label: 'Mudah', elo: 1000 },
	{ id: 'medium', label: 'Sedang', elo: 1500 },
	{ id: 'hard', label: 'Sulit', elo: 2000 }
];

export const DEFAULT_LEVEL = 1500;

/** Kesulitan yang Elo-nya tepat `elo`, atau `null` (mis. partai lama dari slider Elo). */
export function difficultyOf(elo: number): (typeof DIFFICULTIES)[number] | null {
	return DIFFICULTIES.find((difficulty) => difficulty.elo === elo) ?? null;
}

/** Nama Maia di layar: nama kesulitannya, atau Elo-nya untuk partai lama dari slider Elo. */
export function maiaOpponentLabel(elo: number): string {
	const difficulty = difficultyOf(elo);
	return difficulty ? `Maia ${difficulty.label}` : `Maia ${elo}`;
}

/** Kesulitan dengan Elo terdekat; bila sama jauh, yang lebih mudah. */
export function nearestDifficulty(elo: number): (typeof DIFFICULTIES)[number] {
	let nearest = DIFFICULTIES[0];
	for (const difficulty of DIFFICULTIES) {
		if (Math.abs(difficulty.elo - elo) < Math.abs(nearest.elo - elo)) nearest = difficulty;
	}
	return nearest;
}

/**
 * Cara Maia memilih dari sebaran peluang langkah.
 * - `topP`: langkah teratas diambil sampai jumlah peluangnya mencapai nilai ini; sisanya dibuang
 *   agar langkah yang hampir mustahil dimainkan manusia tidak pernah keluar.
 * - `temperature`: 1 berarti sesuai peluang model; di atas 1 sebaran makin rata (makin ceroboh).
 */
export type Sampling = { topP: number; temperature: number };

/** Pilihan langkah saat waktu masih cukup. */
export const NORMAL_SAMPLING: Sampling = { topP: 0.9, temperature: 1 };

/** Pilihan langkah saat waktu nyaris habis: lebih banyak langkah ikut, sebaran lebih rata. */
export const PANIC_SAMPLING: Sampling = { topP: 0.98, temperature: 1.6 };

/** Penurunan Elo maksimum saat panik penuh; hanya tambahan kecil di atas sampling yang longgar. */
export const PANIC_ELO_DROP = 100;

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/** Sampling untuk tekanan waktu `pressure` (0 tenang, 1 panik penuh), diinterpolasi linear. */
export function samplingFor(pressure: number): Sampling {
	const p = clamp01(pressure);
	return {
		topP: NORMAL_SAMPLING.topP + (PANIC_SAMPLING.topP - NORMAL_SAMPLING.topP) * p,
		temperature:
			NORMAL_SAMPLING.temperature + (PANIC_SAMPLING.temperature - NORMAL_SAMPLING.temperature) * p
	};
}

/** Elo yang dipakai model saat tekanan waktu `pressure`, tidak pernah di bawah level terendah. */
export function eloUnderPressure(elo: number, pressure: number): number {
	return Math.max(MAIA_LEVELS[0], elo - PANIC_ELO_DROP * clamp01(pressure));
}

/** Rincian satu undian langkah Maia, untuk ditampilkan saat menelusuri cara kerjanya. */
export type MoveDraw = {
	/** Langkah yang terpilih. */
	uci: string;
	/** Langkah yang lolos batas topP, urut dari peluang terbesar. */
	kept: MovePrediction[];
	/** Bobot tiap langkah di `kept` sesudah temperature, dinormalisasi hingga berjumlah 1. */
	weights: number[];
	/** Banyaknya langkah legal yang dibuang karena berada di luar batas topP. */
	discarded: number;
	/** Angka acak di [0, 1) yang menentukan pilihan. */
	roll: number;
};

/**
 * Undi langkah Maia sesuai peluangnya dan kembalikan rinciannya. `moves` sudah urut dari
 * peluang terbesar. `random` dipanggil tepat sekali dan mengembalikan angka di [0, 1), bisa
 * diganti di test.
 */
export function drawMove(
	moves: readonly MovePrediction[],
	sampling: Sampling = NORMAL_SAMPLING,
	random: () => number = Math.random
): MoveDraw {
	if (moves.length === 0) throw new Error('Tidak ada langkah legal untuk dipilih');

	// Langkah teratas selalu ikut, walau peluangnya sendiri sudah melewati topP.
	const kept: MovePrediction[] = [];
	let total = 0;
	for (const move of moves) {
		kept.push(move);
		total += move.probability;
		if (total >= sampling.topP) break;
	}

	const weights = kept.map((move) => Math.pow(move.probability, 1 / sampling.temperature));
	const sum = weights.reduce((acc, weight) => acc + weight, 0);
	const roll = random();
	// Jumlah bobot bisa sedikit meleset karena pembulatan float; sisanya jatuh ke langkah terakhir.
	let chosen = kept.length - 1;
	let threshold = roll * sum;
	for (let i = 0; i < kept.length; i++) {
		threshold -= weights[i];
		if (threshold < 0) {
			chosen = i;
			break;
		}
	}

	return {
		uci: kept[chosen].uci,
		kept,
		weights: weights.map((weight) => weight / sum),
		discarded: moves.length - kept.length,
		roll
	};
}

/** Pilih langkah Maia secara acak sesuai peluangnya, sepanjang partai. Lihat `drawMove`. */
export function chooseMove(
	moves: readonly MovePrediction[],
	sampling: Sampling = NORMAL_SAMPLING,
	random: () => number = Math.random
): string {
	return drawMove(moves, sampling, random).uci;
}
