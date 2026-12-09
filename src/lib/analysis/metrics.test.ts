import { describe, expect, it } from 'vitest';
import type { EngineEval } from '#lib/api/ranked.ts';
import { ANALYSIS_NODES } from '#lib/engine/analyzer.ts';
import { ANALYSIS_VERSION, gameMetrics, winningChances, type Judgment } from './metrics.ts';

const cp = (n: number): EngineEval => ({ cp: n });
const mate = (n: number): EngineEval => ({ mate: n });

describe('ANALYSIS_VERSION', () => {
	it('memuat jumlah node yang dipakai analyzer', () => {
		expect(ANALYSIS_VERSION).toContain(`n${ANALYSIS_NODES}`);
	});
});

describe('winningChances', () => {
	it('0 untuk posisi seimbang dan simetris', () => {
		expect(winningChances(cp(0), 0)).toBe(0);
		expect(winningChances(cp(200), 0)).toBeCloseTo(-winningChances(cp(-200), 0));
	});

	it('dibatasi 1000 cp, mat sebesar itu', () => {
		expect(winningChances(cp(5000), 0)).toBe(winningChances(cp(1000), 0));
		expect(winningChances(mate(3), 0)).toBe(winningChances(cp(1000), 0));
		expect(winningChances(mate(-3), 0)).toBe(winningChances(cp(-1000), 0));
		expect(winningChances(cp(1000), 0)).toBeCloseTo(0.95, 2);
	});

	it('mate 0: putih yang mat bila ply genap', () => {
		expect(winningChances(mate(0), 2)).toBeLessThan(0);
		expect(winningChances(mate(0), 1)).toBeGreaterThan(0);
	});

	it('0 tanpa cp maupun mate', () => {
		expect(winningChances({}, 0)).toBe(0);
	});
});

describe('gameMetrics', () => {
	// Putih kehilangan sedikit lebih banyak tiap langkah; langkah terakhir hitam membuang posisi menang.
	const swings = [cp(0), cp(-60), cp(0), cp(-120), cp(0), cp(-180), cp(800)];
	// Putih blunder sekali dalam 20 langkah yang sempurna: rata-rata biasa akan 96,4.
	const oneBlunder = [
		...Array.from({ length: 21 }, () => cp(20)),
		...Array.from({ length: 20 }, () => cp(-300))
	];
	const none = (n: number) => Array<Judgment | ''>(n).fill('');

	const cases: {
		name: string;
		evals: EngineEval[];
		color: 'white' | 'black';
		counts: [number, number, number];
		accuracy: number | null;
		judgments: (Judgment | '')[];
	}[] = [
		{
			name: 'putih: satu tiap jenis, blunder hitam tidak dihitung',
			evals: swings,
			color: 'white',
			counts: [1, 1, 1],
			accuracy: 59.9,
			judgments: ['inaccuracy', '', 'mistake', '', 'blunder', '']
		},
		{
			name: 'hitam: peluang menang dibalik',
			evals: swings,
			color: 'black',
			counts: [1, 1, 1],
			accuracy: 21.9,
			judgments: ['', 'inaccuracy', '', 'mistake', '', 'blunder']
		},
		{
			name: 'satu blunder menarik akurasi turun jauh',
			evals: oneBlunder,
			color: 'white',
			counts: [0, 0, 1],
			accuracy: 82.0,
			judgments: [...none(20), 'blunder', ...none(19)]
		},
		{
			name: 'partai sempurna',
			evals: [cp(0), cp(0), cp(0)],
			color: 'white',
			counts: [0, 0, 0],
			accuracy: 100,
			judgments: ['', '']
		},
		{
			name: 'putih memberi mat',
			evals: [cp(0), mate(0)],
			color: 'white',
			counts: [0, 0, 0],
			accuracy: 100,
			judgments: ['']
		},
		{
			name: 'putih masuk ke mat',
			evals: [cp(0), mate(-2)],
			color: 'white',
			counts: [0, 0, 1],
			accuracy: 10.9,
			judgments: ['blunder']
		},
		{
			name: 'menukar mat dengan posisi menang telak tidak berbiaya',
			evals: [mate(3), cp(1200)],
			color: 'white',
			counts: [0, 0, 0],
			accuracy: 100,
			judgments: ['']
		},
		{
			name: 'hitam belum melangkah',
			evals: [cp(0), mate(0)],
			color: 'black',
			counts: [0, 0, 0],
			accuracy: null,
			judgments: ['']
		},
		{
			name: 'tanpa langkah',
			evals: [cp(0)],
			color: 'white',
			counts: [0, 0, 0],
			accuracy: null,
			judgments: []
		}
	];

	it.each(cases)('$name', ({ evals, color, counts, accuracy, judgments }) => {
		const metrics = gameMetrics(evals, color);
		expect([metrics.inaccuracies, metrics.mistakes, metrics.blunders]).toEqual(counts);
		expect(metrics.accuracy).toBe(accuracy);
		expect(metrics.judgments).toEqual(judgments);
	});

	it('tanpa evaluasi sama sekali', () => {
		expect(gameMetrics([], 'white')).toMatchObject({ accuracy: null, judgments: [] });
	});
});
