import { describe, expect, it } from 'vitest';
import type { AnswerPuzzleRequest, PracticeRunPuzzle } from '#lib/api/practice.ts';
import type { StoredPracticeRun } from '#lib/storage/db.ts';
import {
	buildHistory,
	runCurrentPuzzles,
	invalidResultReason,
	newestFirst,
	samePuzzleSet,
	sameResult,
	sessionStats,
	summarize
} from './summary.ts';

function puzzle(position: number, fields: Partial<PracticeRunPuzzle> = {}): PracticeRunPuzzle {
	return {
		position,
		puzzle_id: `p:${position}`,
		set: 's',
		status: 'pending',
		first_try: null,
		wrong_moves: 0,
		duration_ms: null,
		answered_at: null,
		...fields
	};
}

const solved = (position: number, firstTry: boolean, ms: number | null, wrong = firstTry ? 0 : 1) =>
	puzzle(position, { status: 'solved', first_try: firstTry, wrong_moves: wrong, duration_ms: ms });

describe('summarize', () => {
	// Kasus yang sama dengan TestSummarize di api/internal/service/practice_run_service_test.go.
	it('tanpa puzzle', () => {
		expect(summarize([])).toEqual({
			total: 0,
			pending: 0,
			solved: 0,
			skipped: 0,
			first_try_accuracy: null,
			total_duration_ms: 0,
			median_duration_ms: null,
			to_review: []
		});
	});

	it('semua pending', () => {
		expect(summarize([puzzle(1), puzzle(2)])).toMatchObject({
			total: 2,
			pending: 2,
			first_try_accuracy: null,
			median_duration_ms: null,
			to_review: []
		});
	});

	it('sebagian dijawab, jumlah durasi genap', () => {
		expect(
			summarize([
				solved(1, true, 1000),
				solved(2, false, 4000, 2),
				puzzle(3),
				puzzle(4, { status: 'skipped', first_try: false, duration_ms: 3000 }),
				solved(5, true, 2001),
				puzzle(6)
			])
		).toEqual({
			total: 6,
			pending: 2,
			solved: 3,
			skipped: 1,
			first_try_accuracy: 0.5,
			total_duration_ms: 10001,
			median_duration_ms: 2500,
			to_review: [2, 4]
		});
	});

	it('jumlah durasi ganjil, durasi dan first_try kosong', () => {
		expect(
			summarize([
				solved(1, true, 500),
				puzzle(2, { status: 'skipped' }),
				solved(3, true, 900),
				solved(4, true, 100)
			])
		).toEqual({
			total: 4,
			pending: 0,
			solved: 3,
			skipped: 1,
			first_try_accuracy: 0.75,
			total_duration_ms: 1500,
			median_duration_ms: 500,
			to_review: [2]
		});
	});

	it('median dua nilai dibulatkan ke bawah', () => {
		expect(summarize([solved(1, true, 1), solved(2, true, 2)]).median_duration_ms).toBe(1);
	});
});

describe('samePuzzleSet', () => {
	it('tidak bergantung urutan, peka terhadap isi dan jumlah', () => {
		expect(samePuzzleSet(['b', 'a'], ['a', 'b'])).toBe(true);
		expect(samePuzzleSet(['a', 'b'], ['a', 'c'])).toBe(false);
		expect(samePuzzleSet(['a'], ['a', 'b'])).toBe(false);
	});
});

describe('invalidResultReason / sameResult', () => {
	const ok: AnswerPuzzleRequest = {
		status: 'solved',
		first_try: true,
		wrong_moves: 0,
		duration_ms: 1200
	};

	it.each<[string, AnswerPuzzleRequest]>([
		['solved first try', ok],
		[
			'dilewati tanpa durasi',
			{ status: 'skipped', first_try: false, wrong_moves: 0, duration_ms: null }
		]
	])('menerima %s', (_, result) => {
		expect(invalidResultReason(result)).toBeNull();
	});

	it.each<[string, AnswerPuzzleRequest]>([
		['status pending', { ...ok, status: 'pending' as 'solved' }],
		['wrong_moves negatif', { ...ok, first_try: false, wrong_moves: -1 }],
		['durasi negatif', { ...ok, duration_ms: -5 }],
		['first_try untuk puzzle dilewati', { ...ok, status: 'skipped' }],
		['first_try dengan langkah salah', { ...ok, wrong_moves: 1 }]
	])('menolak %s', (_, result) => {
		expect(invalidResultReason(result)).not.toBeNull();
	});

	it('sameResult membandingkan semua field hasil', () => {
		const answered = puzzle(1, { ...ok, answered_at: '2026-01-01T00:00:00.000Z' });
		expect(sameResult(answered, ok)).toBe(true);
		expect(sameResult(answered, { ...ok, duration_ms: null })).toBe(false);
		expect(sameResult(answered, { ...ok, first_try: false })).toBe(false);
	});
});

function run(id: number, fields: Partial<StoredPracticeRun> = {}): StoredPracticeRun {
	return {
		id,
		collection: 'c',
		band: 1200,
		session_number: 1,
		status: 'completed',
		started_at: `2026-01-0${id}T00:00:00.000Z`,
		ended_at: `2026-01-0${id}T00:10:00.000Z`,
		puzzles: [solved(1, true, 1000), solved(2, false, 3000)],
		...fields
	};
}

describe('newestFirst', () => {
	it('started_at turun, lalu id turun', () => {
		const same = '2026-01-05T00:00:00.000Z';
		const sorted = newestFirst([
			run(1),
			run(3),
			run(2, { started_at: same }),
			run(4, { started_at: same })
		]);
		expect(sorted.map((item) => item.id)).toEqual([4, 2, 3, 1]);
	});
});

describe('buildHistory', () => {
	const REF = { collection: 'c', band: 1200, number: 1 };
	const CURRENT = [
		{ id: 'p:2', set: 's' },
		{ id: 'p:1', set: 's' },
		{ id: 'p:9', set: 'baru' }
	];

	it('mencocokkan hasil per id puzzle dan menandai run yang isinya berbeda', () => {
		const older = run(1);
		const newer = run(2, {
			puzzles: [solved(1, true, 1000), solved(2, true, 2000), puzzle(3, { puzzle_id: 'p:9' })],
			status: 'running',
			ended_at: null
		});
		const history = buildHistory(REF, CURRENT, [newer, older]);
		expect(history).toMatchObject({ collection: 'c', band: 1200, session_number: 1 });
		expect(history.runs.map((item) => [item.id, item.hash_matches_current])).toEqual([
			[2, true],
			[1, false]
		]);
		expect(history.puzzles[0]).toEqual({
			position: 1,
			puzzle_id: 'p:2',
			set: 's',
			results: [
				{ status: 'solved', first_try: true, wrong_moves: 0, duration_ms: 2000 },
				{ status: 'solved', first_try: false, wrong_moves: 1, duration_ms: 3000 }
			]
		});
		// Puzzle yang tidak ada di run lama: null.
		expect(history.puzzles[2].results[1]).toBeNull();
		expect(history.puzzles[2].results[0]).toMatchObject({ status: 'pending' });
	});

	it('trend hanya run completed dengan isi sama, terlama dulu', () => {
		const current = [
			{ id: 'p:1', set: 's' },
			{ id: 'p:2', set: 's' }
		];
		const history = buildHistory(REF, current, [
			run(4, { status: 'abandoned' }),
			run(3, { puzzles: [solved(1, true, 1000)] }),
			run(2),
			run(1)
		]);
		expect(history.trend).toEqual([
			{
				run_id: 1,
				ended_at: '2026-01-01T00:10:00.000Z',
				first_try_accuracy: 0.5,
				median_duration_ms: 2000,
				total_duration_ms: 4000
			},
			expect.objectContaining({ run_id: 2 })
		]);
	});

	it('tanpa run', () => {
		const history = buildHistory(REF, CURRENT, []);
		expect(history.current_from).toBe('session');
		expect(history.runs).toEqual([]);
		expect(history.trend).toEqual([]);
		expect(history.puzzles.map((item) => item.results)).toEqual([[], [], []]);
	});
});

describe('runCurrentPuzzles', () => {
	it('daftar puzzle run diurutkan menurut posisi', () => {
		const stored = run(1, {
			puzzles: [puzzle(2, { puzzle_id: 'p:b', set: 'y' }), puzzle(1, { puzzle_id: 'p:a' })]
		});
		expect(runCurrentPuzzles(stored)).toEqual([
			{ id: 'p:a', set: 's' },
			{ id: 'p:b', set: 'y' }
		]);
	});
});

describe('sessionStats', () => {
	it('menghitung run selesai per sesi dan run yang berjalan', () => {
		const stats = sessionStats([
			run(1),
			run(2),
			run(3, { session_number: 2, status: 'abandoned' }),
			run(4, { collection: 'x', status: 'running' }),
			// Sesi bernomor sama di band lain dihitung terpisah.
			run(5, { band: 1400 })
		]);
		expect([...stats.completed]).toEqual([
			['c/1200/1', 2],
			['c/1400/1', 1]
		]);
		expect(stats.activeRun).toEqual({ id: 4, collection: 'x', band: 1200, number: 1 });
	});
});
