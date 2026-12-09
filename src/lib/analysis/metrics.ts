// Metrik permainan dari evaluasi engine: penilaian tiap langkah pemain (inaccuracy, mistake,
// blunder) dan akurasi. Port `api/internal/analysis/metrics.go` (`lichess-v2`), tanpa I/O.

import type { Color } from 'chessground/types';
import type { EngineEval } from '#lib/api/ranked.ts';

/**
 * Versi analisis yang dicatat di tiap game: engine, jumlah node, dan rumus metrik. Ubah bila salah
 * satunya berubah, supaya analisis lama bisa dibedakan.
 */
export const ANALYSIS_VERSION = 'sf19-lite-n200000-lichess-v2';

export type Judgment = 'inaccuracy' | 'mistake' | 'blunder';

/** Penurunan peluang menang pemain yang membuat sebuah langkah jadi inaccuracy, mistake, blunder. */
const INACCURACY_DROP = 0.1;
const MISTAKE_DROP = 0.2;
const BLUNDER_DROP = 0.3;

/** Batas centipawn untuk peluang menang: keunggulan lebih besar dihitung sama, mat sebesar ini. */
const MAX_CHANCES_CP = 1000;

export interface GameMetrics {
	/** 0–100, satu desimal; `null` bila pemain belum melangkah. */
	accuracy: number | null;
	inaccuracies: number;
	mistakes: number;
	blunders: number;
	/** Satu per ply: penilaian langkah pemain, `''` untuk langkah biasa dan langkah lawan. */
	judgments: (Judgment | '')[];
}

/**
 * Peluang menang putih (−1..1) di posisi sesudah `ply` langkah. Mat dihitung sebesar
 * `MAX_CHANCES_CP` untuk pihak yang mematikan, jadi menukar mat dengan posisi menang telak nyaris
 * tidak berbiaya. `mate: 0` berarti pihak yang giliran sudah mat: putih bila `ply` genap.
 */
export function winningChances(evaluation: EngineEval, ply: number): number {
	let cp: number;
	if (evaluation.mate !== undefined) {
		if (evaluation.mate > 0) cp = MAX_CHANCES_CP;
		else if (evaluation.mate < 0) cp = -MAX_CHANCES_CP;
		else cp = ply % 2 === 0 ? -MAX_CHANCES_CP : MAX_CHANCES_CP;
	} else if (evaluation.cp !== undefined) {
		cp = Math.min(Math.max(evaluation.cp, -MAX_CHANCES_CP), MAX_CHANCES_CP);
	} else {
		return 0;
	}
	return 2 / (1 + Math.exp(-0.00368208 * cp)) - 1;
}

/** Akurasi satu langkah (0–100) dari penurunan peluang menang pemain. */
function moveAccuracy(drop: number): number {
	if (drop <= 0) return 100;
	// Satu poin lebih untuk ketidakpastian analisis engine, seperti di Lichess.
	const accuracy = 103.1668 * Math.exp(-0.04354 * 50 * drop) - 3.1669 + 1;
	return Math.min(Math.max(accuracy, 0), 100);
}

function stdDev(values: readonly number[]): number {
	const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
	const squares = values.reduce((sum, value) => sum + (value - mean) ** 2, 0);
	return Math.sqrt(squares / values.length);
}

/**
 * Bobot tiap ply: simpangan baku persentase menang di jendela posisi yang berakhir tepat sesudah
 * ply itu, dibatasi 0,5–12. Jendelanya sepersepuluh jumlah posisi, antara 2 dan 8.
 */
function volatilityWeights(winPercents: readonly number[]): number[] {
	const plies = winPercents.length - 1;
	if (plies <= 0) return [];
	const size = Math.min(Math.max(Math.floor(winPercents.length / 10), 2), 8);
	return Array.from({ length: plies }, (_, ply) => {
		const start = Math.max(0, ply + 2 - size);
		return Math.min(Math.max(stdDev(winPercents.slice(start, start + size)), 0.5), 12);
	});
}

function weightedMean(values: readonly number[], weights: readonly number[]): number {
	let sum = 0;
	let total = 0;
	values.forEach((value, i) => {
		sum += value * weights[i];
		total += weights[i];
	});
	return sum / total;
}

/** Rata-rata harmonik; tiap nilai dihitung minimal 1 agar akurasi 0 tetap terhingga. */
function harmonicMean(values: readonly number[]): number {
	const inverses = values.reduce((sum, value) => sum + 1 / Math.max(1, value), 0);
	return values.length / inverses;
}

/**
 * Metrik pemain `playerColor` dari evaluasi semua posisi partai (posisi awal lebih dulu). Hanya
 * langkah pemain yang dinilai. Akurasi seperti di Lichess: rata-rata dua rata-rata, yang berbobot
 * volatilitas dan yang harmonik, agar satu langkah buruk menarik akurasi turun jauh.
 */
export function gameMetrics(evals: readonly EngineEval[], playerColor: Color): GameMetrics {
	const white = playerColor === 'white';
	const chances = evals.map((evaluation, ply) => winningChances(evaluation, ply));
	const volatility = volatilityWeights(chances.map((chance) => 50 + 50 * chance));
	const metrics: GameMetrics = {
		accuracy: null,
		inaccuracies: 0,
		mistakes: 0,
		blunders: 0,
		judgments: Array.from({ length: Math.max(0, evals.length - 1) }, () => '')
	};
	const accuracies: number[] = [];
	const weights: number[] = [];
	for (let ply = 0; ply + 1 < evals.length; ply++) {
		if ((ply % 2 === 0) !== white) continue;
		const sign = white ? 1 : -1;
		const drop = Math.max(0, sign * chances[ply] - sign * chances[ply + 1]);
		if (drop >= BLUNDER_DROP) {
			metrics.blunders++;
			metrics.judgments[ply] = 'blunder';
		} else if (drop >= MISTAKE_DROP) {
			metrics.mistakes++;
			metrics.judgments[ply] = 'mistake';
		} else if (drop >= INACCURACY_DROP) {
			metrics.inaccuracies++;
			metrics.judgments[ply] = 'inaccuracy';
		}
		accuracies.push(moveAccuracy(drop));
		weights.push(volatility[ply]);
	}
	if (accuracies.length > 0) {
		const mean = (weightedMean(accuracies, weights) + harmonicMean(accuracies)) / 2;
		metrics.accuracy = Math.round(mean * 10) / 10;
	}
	return metrics;
}

export const JUDGMENT_GLYPH: Record<Judgment, string> = {
	blunder: '??',
	mistake: '?',
	inaccuracy: '?!'
};

export const JUDGMENT_LABEL: Record<Judgment, string> = {
	blunder: 'Blunder',
	mistake: 'Mistake',
	inaccuracy: 'Inaccuracy'
};

/** Token warna CSS tiap penilaian, didefinisikan di `src/routes/layout.css`. */
export const JUDGMENT_COLOR_VAR: Record<Judgment, string> = {
	blunder: '--judgment-blunder',
	mistake: '--judgment-mistake',
	inaccuracy: '--judgment-inaccuracy'
};
