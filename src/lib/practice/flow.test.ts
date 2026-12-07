import { describe, expect, it } from 'vitest';
import type { PracticeRun, PracticeRunPuzzle } from '#lib/api/practice.ts';
import {
	decideStart,
	formatAccuracy,
	formatDuration,
	missingPuzzleResult,
	nextPending,
	runProgress
} from './flow';

const REF = { provider: 'lichess', collection: 'alekhine-defense', number: 1 };

function puzzle(
	position: number,
	status: PracticeRunPuzzle['status'] = 'pending'
): PracticeRunPuzzle {
	return {
		position,
		puzzle_id: `lichess:p${position}`,
		set: 'as-white',
		status,
		first_try: status === 'pending' ? null : true,
		wrong_moves: 0,
		duration_ms: null,
		answered_at: null
	};
}

function run(overrides: Partial<PracticeRun> = {}): PracticeRun {
	return {
		id: 1,
		provider: REF.provider,
		collection: REF.collection,
		session_number: REF.number,
		status: 'running',
		started_at: '2026-12-05T10:00:00+07:00',
		ended_at: null,
		puzzles: [puzzle(1), puzzle(2)],
		summary: {
			total: 2,
			pending: 2,
			solved: 0,
			skipped: 0,
			first_try_accuracy: null,
			total_duration_ms: 0,
			median_duration_ms: null,
			to_review: []
		},
		...overrides
	};
}

describe('decideStart', () => {
	it('mulai baru bila tidak ada run berjalan', () => {
		expect(decideStart(null, REF)).toEqual({ kind: 'start' });
	});

	it('melanjutkan run untuk sesi yang sama', () => {
		const active = run();
		expect(decideStart(active, REF)).toEqual({ kind: 'resume', run: active });
	});

	it.each([{ provider: 'other-source' }, { collection: 'sicilian' }, { session_number: 2 }])(
		'konflik bila run berjalan untuk sesi lain (%j)',
		(overrides) => {
			const active = run(overrides);
			expect(decideStart(active, REF)).toEqual({ kind: 'conflict', run: active });
		}
	);
});

describe('nextPending', () => {
	const puzzles = [puzzle(1, 'solved'), puzzle(2), puzzle(3, 'skipped'), puzzle(4), puzzle(5)];

	it('dari awal: puzzle pending pertama', () => {
		expect(nextPending(puzzles, null, new Set())?.position).toBe(2);
	});

	it('melewati puzzle yang sudah terjawab di server maupun di klien', () => {
		expect(nextPending(puzzles, 2, new Set([2]))?.position).toBe(4);
		expect(nextPending(puzzles, 2, new Set([2, 4]))?.position).toBe(5);
	});

	it('berputar ke awal bila ada puzzle pending yang terlewat', () => {
		expect(nextPending(puzzles, 5, new Set([4, 5]))?.position).toBe(2);
	});

	it('null bila semua sudah terjawab', () => {
		expect(nextPending(puzzles, 5, new Set([2, 4, 5]))).toBeNull();
		expect(nextPending([], null, new Set())).toBeNull();
	});

	it('tidak bergantung pada urutan array', () => {
		expect(nextPending([puzzle(3), puzzle(1)], null, new Set())?.position).toBe(1);
	});
});

describe('missingPuzzleResult', () => {
	it('skipped tanpa durasi dan sah menurut aturan first_try', () => {
		expect(missingPuzzleResult()).toEqual({
			status: 'skipped',
			first_try: false,
			wrong_moves: 0,
			duration_ms: null
		});
	});
});

describe('format', () => {
	it('akurasi dalam persen', () => {
		expect(formatAccuracy(0.8333)).toBe('83%');
		expect(formatAccuracy(1)).toBe('100%');
		expect(formatAccuracy(null)).toBe('–');
	});

	it('durasi singkat', () => {
		expect(formatDuration(null)).toBe('–');
		expect(formatDuration(400)).toBe('0 dtk');
		expect(formatDuration(45_000)).toBe('45 dtk');
		expect(formatDuration(185_000)).toBe('3 mnt 5 dtk');
		expect(formatDuration(120_000)).toBe('2 mnt');
		expect(formatDuration(3_720_000)).toBe('1 jam 2 mnt');
	});
});

describe('runProgress', () => {
	it('menghitung puzzle yang sudah dijawab dari pending', () => {
		expect(runProgress({ total: 20, pending: 13 })).toEqual({
			answered: 7,
			total: 20,
			ratio: 0.35
		});
	});

	it('nol bila belum ada yang dijawab', () => {
		expect(runProgress({ total: 20, pending: 20 })).toEqual({ answered: 0, total: 20, ratio: 0 });
	});

	it('penuh bila semua sudah dijawab', () => {
		expect(runProgress({ total: 20, pending: 0 })).toEqual({ answered: 20, total: 20, ratio: 1 });
	});

	it('rasio 0 untuk run tanpa puzzle', () => {
		expect(runProgress({ total: 0, pending: 0 })).toEqual({ answered: 0, total: 0, ratio: 0 });
	});
});
