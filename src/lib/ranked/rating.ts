// Aturan rating Ranked, tanpa I/O. Perubahan rating tetap menurut hasil (`fixed-10` di api),
// tidak bergantung pada analisis engine. Level dan warna Maia mengikuti `maiaEloFor` dan
// `pickColor` di api/internal/service/maia_challenge_service.go.

import type { Color } from 'chessground/types';
import type { RankedChallenge, RankedGame, RankedGameResult } from '#lib/api/ranked.ts';
import { MAIA_LEVELS } from '#lib/maia/play.ts';

/** Nama aturan yang dicatat di tiap game, agar riwayat tetap terbaca bila aturannya berubah. */
export const RATING_RULE = 'fixed-10';

/** Perubahan rating per hasil; game yang ditinggal dihitung kalah. */
export const RATING_DELTA: Record<RankedGameResult, number> = { win: 10, draw: 0, loss: -10 };

const MIN_MAIA_ELO = MAIA_LEVELS[0];
const MAX_MAIA_ELO = MAIA_LEVELS[MAIA_LEVELS.length - 1];
const MAIA_STEP = MAIA_LEVELS[1] - MAIA_LEVELS[0];

/**
 * Delta efektif satu game: kekalahan di dekat `floor` (rating awal tahap) hanya mengurangi sampai
 * rating tetap di `floor`.
 */
export function rateGame(result: RankedGameResult, ratingBefore: number, floor: number): number {
	return Math.max(RATING_DELTA[result], floor - ratingBefore);
}

/** Level Maia terdekat dengan `rating`, setengah dibulatkan ke atas, dalam batas level Maia. */
export function maiaEloFor(rating: number): number {
	const elo = Math.floor((rating + MAIA_STEP / 2) / MAIA_STEP) * MAIA_STEP;
	return Math.min(Math.max(elo, MIN_MAIA_ELO), MAX_MAIA_ELO);
}

/** Jumlah game terakhir yang ditimbang `pickColor`. */
export const COLOR_HISTORY = 5;

/**
 * Warna pemain untuk game berikutnya dari warna game-game terakhir, yang terbaru dulu. Sesudah dua
 * game dengan warna sama, warna lain yang dipilih, jadi tidak ada warna yang muncul tiga kali
 * berturut-turut. Selain itu diundi, tiap warna berbobot satu ditambah seberapa sering warna lain
 * muncul di `COLOR_HISTORY` game terakhir, jadi warna yang jarang lebih mungkin. `intN` memberi
 * bilangan bulat acak di [0, n).
 */
export function pickColor(recent: readonly Color[], intN: (n: number) => number): Color {
	if (recent.length >= 2 && recent[0] === recent[1]) {
		return recent[0] === 'white' ? 'black' : 'white';
	}
	let white = 0;
	let black = 0;
	for (const color of recent.slice(0, COLOR_HISTORY)) {
		if (color === 'white') white++;
		else black++;
	}
	return intN(white + black + 2) < black + 1 ? 'white' : 'black';
}

/** Rating sekarang: hasil game terakhir yang sudah dinilai, atau rating awal tahap. */
export function currentRating(challenge: Pick<RankedChallenge, 'start_rating' | 'games'>): number {
	for (let i = challenge.games.length - 1; i >= 0; i--) {
		const after = challenge.games[i].rating_after;
		if (after !== null) return after;
	}
	return challenge.start_rating;
}

export interface ChallengeSummary {
	games: number;
	wins: number;
	losses: number;
	draws: number;
	current: number;
	peak: number;
	/** Bagian jalan dari rating awal ke target, 0 sampai 100. */
	progress: number;
}

/** Ringkasan satu tahap dari game-game yang sudah dinilai. */
export function summarize(challenge: RankedChallenge): ChallengeSummary {
	const rated = challenge.games.filter((game) => game.status === 'rated');
	const count = (result: RankedGame['result']) =>
		rated.filter((game) => game.result === result).length;
	const current = currentRating(challenge);
	const peak = Math.max(challenge.start_rating, ...rated.map((game) => game.rating_after ?? 0));
	const span = challenge.target_rating - challenge.start_rating;
	const progress = Math.round(((current - challenge.start_rating) / span) * 100);
	return {
		games: challenge.games.length,
		wins: count('win'),
		losses: count('loss'),
		draws: count('draw'),
		current,
		peak,
		progress: Math.min(100, Math.max(0, progress))
	};
}

/** Delta bertanda untuk tampilan, mis. `+10`, `−10`, atau `±0`. */
export function signedDelta(delta: number): string {
	if (delta > 0) return `+${delta}`;
	if (delta < 0) return `−${Math.abs(delta)}`;
	return '±0';
}
