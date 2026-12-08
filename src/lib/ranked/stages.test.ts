import { describe, expect, it } from 'vitest';
import type { RankedChallenge } from '#lib/api/ranked.ts';
import { RANKED_STAGES, stageInfo, stageStatuses } from './stages.ts';

type Entry = Pick<RankedChallenge, 'stage' | 'status'>;

const states = (challenges: Entry[]) => stageStatuses(challenges).map((stage) => stage.state);

describe('RANKED_STAGES', () => {
	it('Pion sampai Raja, tiap target menjadi awal tahap berikutnya', () => {
		expect(RANKED_STAGES.map((stage) => [stage.name, stage.start, stage.target])).toEqual([
			['Pion', 600, 800],
			['Kuda', 800, 1200],
			['Gajah', 1200, 1600],
			['Benteng', 1600, 2000],
			['Menteri', 2000, 2400],
			['Raja', 2400, 2600]
		]);
		for (let i = 1; i < RANKED_STAGES.length; i++) {
			expect(RANKED_STAGES[i].start).toBe(RANKED_STAGES[i - 1].target);
		}
	});

	it('stageInfo hanya mengenal tahap yang ada', () => {
		expect(stageInfo('rook')?.start).toBe(1600);
		expect(stageInfo('emperor')).toBeUndefined();
	});
});

describe('stageStatuses', () => {
	it('awalnya hanya Pion yang terbuka', () => {
		expect(states([])).toEqual(['available', 'locked', 'locked', 'locked', 'locked', 'locked']);
	});

	it('tahap berjalan', () => {
		expect(states([{ stage: 'pawn', status: 'active' }])).toEqual([
			'active',
			'locked',
			'locked',
			'locked',
			'locked',
			'locked'
		]);
	});

	it('Kuda terbuka sesudah Pion lolos', () => {
		expect(states([{ stage: 'pawn', status: 'completed' }]).slice(0, 3)).toEqual([
			'passed',
			'available',
			'locked'
		]);
	});

	it('Pion yang diakhiri tidak membuka Kuda dan bisa dimulai lagi', () => {
		expect(states([{ stage: 'pawn', status: 'abandoned' }]).slice(0, 2)).toEqual([
			'available',
			'locked'
		]);
	});

	it('lolos tetap lolos walau ada percobaan lain yang diakhiri', () => {
		const challenges: Entry[] = [
			{ stage: 'pawn', status: 'abandoned' },
			{ stage: 'pawn', status: 'completed' },
			{ stage: 'knight', status: 'abandoned' }
		];
		expect(states(challenges).slice(0, 3)).toEqual(['passed', 'available', 'locked']);
	});

	it('semua tahap lolos berarti tamat', () => {
		const all = RANKED_STAGES.map((stage) => ({
			stage: stage.stage,
			status: 'completed' as const
		}));
		expect(states(all).every((state) => state === 'passed')).toBe(true);
	});
});
