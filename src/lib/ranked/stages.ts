// Tahap Ranked: tingkat bidak yang sama dengan level puzzle (`bandTier`), dari Pion sampai Raja.
// Tiap tahap mulai di batas bawah tingkatnya dan lolos di batas bawah tingkat berikutnya, dibatasi
// level Maia (600–2600). Tahap terbuka berurutan: tahap berikutnya baru bisa dimulai sesudah tahap
// sebelumnya lolos.

import type { RankedChallenge, RankedStage } from '#lib/api/ranked.ts';
import { bandTier } from '#lib/puzzle/band.ts';

export interface StageInfo {
	stage: RankedStage;
	/** Nama tingkat, mis. `Kuda`. */
	name: string;
	/** Rating awal sekaligus batas bawah rating selama tahap. */
	start: number;
	/** Rating yang meloloskan tahap. */
	target: number;
}

function stage(id: RankedStage, start: number, target: number): StageInfo {
	return { stage: id, name: bandTier(start), start, target };
}

/** Urut dari tahap pertama; batasnya mengikuti `TIERS` di `puzzle/band.ts`. */
export const RANKED_STAGES: readonly StageInfo[] = [
	stage('pawn', 600, 800),
	stage('knight', 800, 1200),
	stage('bishop', 1200, 1600),
	stage('rook', 1600, 2000),
	stage('queen', 2000, 2400),
	stage('king', 2400, 2600)
];

/** Info tahap, atau `undefined` bila bukan tahap yang dikenal. */
export function stageInfo(id: unknown): StageInfo | undefined {
	return RANKED_STAGES.find((info) => info.stage === id);
}

/**
 * - `passed`: pernah lolos; tidak bisa dimainkan lagi.
 * - `active`: sedang ditempuh.
 * - `available`: bisa dimulai.
 * - `locked`: tahap sebelumnya belum lolos.
 */
export type StageState = 'passed' | 'active' | 'available' | 'locked';

export interface StageStatus extends StageInfo {
	state: StageState;
}

/** Keadaan tiap tahap dari semua challenge yang tersimpan, urut dari tahap pertama. */
export function stageStatuses(
	challenges: readonly Pick<RankedChallenge, 'stage' | 'status'>[]
): StageStatus[] {
	let previousPassed = true;
	return RANKED_STAGES.map((info) => {
		const mine = challenges.filter((challenge) => challenge.stage === info.stage);
		let state: StageState;
		if (mine.some((challenge) => challenge.status === 'completed')) state = 'passed';
		else if (mine.some((challenge) => challenge.status === 'active')) state = 'active';
		else state = previousPassed ? 'available' : 'locked';
		previousPassed = state === 'passed';
		return { ...info, state };
	});
}
