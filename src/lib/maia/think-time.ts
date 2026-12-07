import type { MovePrediction } from './decode.ts';

/*
 * Lama berpikir Maia, dibuat mirip pemain online. Kerangkanya mengikuti `humanize()` Lucas Chess
 * (anggaran dari jam, pembukaan dipercepat, langkah paksa cepat, ikut tempo lawan, batas atas),
 * ditambah kerumitan posisi dari sebaran peluang Maia, variasi lognormal, dan mode panik.
 * Semua angka di bawah adalah nilai awal yang bisa disetel sesudah dimainkan.
 */

/** Jeda minimum sebelum Maia melangkah, agar animasi langkah pemain selesai lebih dulu. */
export const MIN_THINK_MS = 300;

/** Rentang lama berpikir pada partai tanpa batas waktu. */
export const UNTIMED_MIN_MS = 500;
export const UNTIMED_MAX_MS = 3000;
const UNTIMED_NOISE_SIGMA = 0.25;

/** Di bawah sisa waktu ini Maia masuk mode panik: langkah cepat dan pilihan lebih ceroboh. */
export const TIME_TROUBLE_MS = 15_000;
const PANIC_MIN_MS = 300;
const PANIC_MAX_MS = 1500;
/** Bagian increment yang masih dipakai saat panik. */
const PANIC_INCREMENT_SHARE = 0.5;

/** Anggaran dasar: sisa waktu dibagi rata ke sekian langkah, dikurangi sedikit cadangan. */
const MOVES_TO_GO = 40;
const BUDGET_SHARE = 0.9;

/** Pembukaan: langkah 1 memakai 10% anggaran, naik 4,5% per langkah sampai penuh di langkah 21. */
const OPENING_START = 0.1;
const OPENING_STEP = 0.045;

/** Peluang langkah teratas mulai dari sini dianggap jelas (ambil kembali, keluar dari skak). */
export const OBVIOUS_PROBABILITY = 0.85;
const OBVIOUS_MIN_MS = 300;
const OBVIOUS_MAX_MS = 500;

/** Kerumitan diukur atas sekian langkah teratas saja, seperti manusia menimbang beberapa calon. */
const COMPLEXITY_BREADTH = 6;
/** Faktor anggaran untuk posisi paling sederhana sampai paling rumit: 0.3× … 2.0×. */
const COMPLEXITY_MIN_FACTOR = 0.3;
const COMPLEXITY_RANGE = 1.7;

/** Ikut tempo pemain: minimal 80% rata-ratanya, maksimal 1,5× hasil hitungan. */
export const TEMPO_SAMPLES = 5;
const TEMPO_FLOOR = 0.8;
const TEMPO_CAP = 1.5;

/** Variasi lognormal; median 1×, sebagian besar pendek dengan sesekali jauh lebih panjang. */
const NOISE_SIGMA = 0.5;

/** Sesekali berpikir sangat lama di posisi rumit. */
const LONG_THINK_CHANCE = 0.04;
const LONG_THINK_COMPLEXITY = 0.6;
const LONG_THINK_MIN = 3;
const LONG_THINK_MAX = 5;

/** Batas atas mutlak dan relatif terhadap sisa waktu. */
const MAX_THINK_MS = 45_000;
const MAX_REMAINING_SHARE = 0.2;

export type ThinkInput = {
	/** Sisa waktu Maia saat gilirannya dimulai, atau `null` untuk partai tanpa batas waktu. */
	remainingMs: number | null;
	incrementMs: number;
	/** Nomor langkah penuh (1 untuk langkah pertama tiap pihak). */
	fullmove: number;
	/** Prediksi Maia untuk posisi ini, urut dari peluang terbesar. */
	moves: readonly MovePrediction[];
	/** Rata-rata lama berpikir pemain di beberapa langkah terakhir, bila sudah cukup data. */
	playerAvgMs: number | null;
};

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function between(min: number, max: number, random: () => number): number {
	return min + (max - min) * random();
}

/** Faktor acak lognormal dengan median 1 (Box-Muller). */
function lognormal(sigma: number, random: () => number): number {
	const u1 = 1 - random();
	const u2 = random();
	const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
	return Math.exp(sigma * z);
}

/** Tekanan waktu: 0 bila waktu masih cukup atau tanpa batas waktu, naik linear sampai 1 di 0 detik. */
export function timePressure(remainingMs: number | null): number {
	if (remainingMs === null) return 0;
	return clamp(1 - remainingMs / TIME_TROUBLE_MS, 0, 1);
}

/**
 * Kerumitan posisi 0..1 dari entropy sebaran peluang langkah, dinormalisasi atas beberapa calon
 * teratas. Satu langkah dominan berarti 0; peluang tersebar rata berarti 1.
 */
export function moveComplexity(moves: readonly MovePrediction[]): number {
	const breadth = Math.min(moves.length, COMPLEXITY_BREADTH);
	if (breadth <= 1) return 0;
	let entropy = 0;
	for (const { probability } of moves) {
		if (probability > 0) entropy -= probability * Math.log(probability);
	}
	return clamp(entropy / Math.log(breadth), 0, 1);
}

/** Langkah yang dimainkan manusia nyaris tanpa berpikir: satu-satunya langkah legal atau sangat dominan. */
export function isObvious(moves: readonly MovePrediction[]): boolean {
	return moves.length <= 1 || moves[0].probability >= OBVIOUS_PROBABILITY;
}

function openingFactor(fullmove: number): number {
	return Math.min(1, OPENING_START + Math.max(0, fullmove - 1) * OPENING_STEP);
}

/**
 * Lama Maia berpikir untuk satu langkah, dalam milidetik, dihitung sejak gilirannya dimulai.
 * `random` mengembalikan angka di [0, 1), bisa diganti di test.
 */
export function thinkTimeMs(input: ThinkInput, random: () => number = Math.random): number {
	const { remainingMs, incrementMs, fullmove, moves, playerAvgMs } = input;
	const complexity = moveComplexity(moves);

	if (remainingMs === null) {
		if (isObvious(moves)) return UNTIMED_MIN_MS;
		const base = UNTIMED_MIN_MS + (UNTIMED_MAX_MS - UNTIMED_MIN_MS) * complexity;
		const noisy = base * lognormal(UNTIMED_NOISE_SIGMA, random);
		return Math.round(clamp(noisy, UNTIMED_MIN_MS, UNTIMED_MAX_MS));
	}

	if (isObvious(moves)) return Math.round(between(OBVIOUS_MIN_MS, OBVIOUS_MAX_MS, random));

	let ms = (BUDGET_SHARE * (remainingMs + MOVES_TO_GO * incrementMs)) / MOVES_TO_GO;
	ms *= openingFactor(fullmove);
	ms *= COMPLEXITY_MIN_FACTOR + COMPLEXITY_RANGE * complexity;
	if (playerAvgMs !== null) ms = Math.min(Math.max(TEMPO_FLOOR * playerAvgMs, ms), TEMPO_CAP * ms);
	ms *= lognormal(NOISE_SIGMA, random);
	if (complexity > LONG_THINK_COMPLEXITY && random() < LONG_THINK_CHANCE) {
		ms *= between(LONG_THINK_MIN, LONG_THINK_MAX, random);
	}
	ms = Math.min(ms, MAX_THINK_MS, MAX_REMAINING_SHARE * remainingMs);

	if (remainingMs < TIME_TROUBLE_MS) {
		const panic = between(PANIC_MIN_MS, PANIC_MAX_MS, random) + PANIC_INCREMENT_SHARE * incrementMs;
		ms = Math.min(ms, panic);
	}
	// Batas minimum tetap berlaku walau melebihi sisa waktu: dari sinilah Maia sesekali kalah waktu.
	return Math.round(Math.max(MIN_THINK_MS, ms));
}
