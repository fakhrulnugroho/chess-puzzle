import { describe, expect, it } from 'vitest';
import { createRun, recordAttempt, skipPuzzle, type RushRunState } from './rules';
import { restoreRun, serializeRun } from './saved';

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0);

function sampleRun(): RushRunState {
	const run = createRun(
		{
			mode: 'blitz_5m',
			seed: 7,
			puzzles: [
				{ id: 'lichess:a', fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: ['a1a2'], rating: 650 },
				{ id: 'lichess:b', fen: '8/8/8/8/8/8/8/8 b - - 0 1', moves: ['a7a6'], rating: 700 },
				{ id: 'lichess:c', fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: ['h1h2'], rating: 720 }
			]
		},
		'run-1',
		T0
	);
	return skipPuzzle(recordAttempt(run, false, 2500, T0 + 2500));
}

function tamper(mutate: (value: Record<string, unknown>) => void): string {
	const value = JSON.parse(serializeRun(sampleRun())) as Record<string, unknown>;
	mutate(value);
	return JSON.stringify(value);
}

describe('restoreRun', () => {
	it('memulihkan run yang disimpan apa adanya', () => {
		const run = sampleRun();
		expect(restoreRun(serializeRun(run))).toEqual(run);
	});

	it('kosong, JSON rusak, atau versi lain dianggap tidak ada', () => {
		expect(restoreRun(null)).toBeNull();
		expect(restoreRun('{not json')).toBeNull();
		expect(restoreRun('null')).toBeNull();
		expect(restoreRun(tamper((v) => (v.version = 99)))).toBeNull();
	});

	it('menolak mode tidak dikenal, seed negatif, atau tangga kosong', () => {
		expect(restoreRun(tamper((v) => (v.mode = 'bullet')))).toBeNull();
		expect(restoreRun(tamper((v) => (v.seed = -1)))).toBeNull();
		expect(restoreRun(tamper((v) => (v.puzzles = [])))).toBeNull();
	});

	it('menolak indeks di luar tangga atau jawaban lebih banyak dari indeks', () => {
		expect(restoreRun(tamper((v) => (v.index = 4)))).toBeNull();
		expect(restoreRun(tamper((v) => (v.index = 0)))).toBeNull();
	});

	it('menolak jawaban yang bentuknya tidak sah', () => {
		expect(restoreRun(tamper((v) => (v.attempts = [{ puzzle_id: 'x', solved: 'ya' }])))).toBeNull();
		expect(
			restoreRun(
				tamper((v) => (v.attempts = [{ puzzle_id: 'x', solved: true, duration_ms: -1, at: T0 }]))
			)
		).toBeNull();
	});
});
