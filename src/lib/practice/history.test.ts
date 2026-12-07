import { describe, expect, it } from 'vitest';
import type { HistoryResult, HistoryRun, PracticeHistory } from '#lib/api/practice.ts';
import {
	buildHistoryView,
	formatRunDate,
	formatRunDay,
	puzzleHighlight,
	resultOutcome,
	runMarkers,
	runOrdinal,
	runWindow,
	type ResultOutcome
} from './history';

const SUMMARY = {
	total: 2,
	pending: 0,
	solved: 2,
	skipped: 0,
	first_try_accuracy: 1,
	total_duration_ms: 0,
	median_duration_ms: null,
	to_review: []
};

function run(id: number, overrides: Partial<HistoryRun> = {}): HistoryRun {
	return {
		id,
		started_at: '2026-12-05T11:00:00+07:00',
		ended_at: '2026-12-05T11:30:00+07:00',
		status: 'completed',
		hash_matches_current: true,
		summary: SUMMARY,
		...overrides
	};
}

const clean: HistoryResult = { status: 'solved', first_try: true, wrong_moves: 0, duration_ms: 1 };
const recovered: HistoryResult = {
	status: 'solved',
	first_try: false,
	wrong_moves: 2,
	duration_ms: 1
};
const failed: HistoryResult = {
	status: 'skipped',
	first_try: false,
	wrong_moves: 0,
	duration_ms: 1
};
const pending: HistoryResult = {
	status: 'pending',
	first_try: null,
	wrong_moves: 0,
	duration_ms: null
};

const completed = (count: number) => Array.from({ length: count }, (_, i) => run(i + 1));

describe('resultOutcome', () => {
	it('memetakan hasil ke lima jenis sel', () => {
		expect([clean, recovered, failed, pending, null].map(resultOutcome)).toEqual([
			'clean',
			'recovered',
			'failed',
			'pending',
			'absent'
		]);
	});
});

describe('puzzleHighlight', () => {
	const check = (outcomes: ResultOutcome[], runs = completed(outcomes.length)) =>
		puzzleHighlight(outcomes, runs);

	it('membaik bila hasil terakhir lebih baik', () => {
		expect(check(['clean', 'recovered'])).toBe('improving');
		expect(check(['clean', 'failed', 'failed'])).toBe('improving');
	});

	it('memburuk bila hasil terakhir lebih buruk', () => {
		expect(check(['recovered', 'clean'])).toBe('worsening');
		expect(check(['failed', 'clean'])).toBe('worsening');
	});

	it('konsisten bermasalah bila dua hasil terakhir tidak bersih, walau membaik', () => {
		expect(check(['failed', 'failed'])).toBe('struggling');
		expect(check(['recovered', 'failed'])).toBe('struggling');
		expect(check(['failed', 'recovered', 'clean'])).toBe('struggling');
	});

	it('tanpa sorotan bila hasilnya tetap bersih atau belum ada dua hasil', () => {
		expect(check(['clean', 'clean'])).toBeNull();
		expect(check(['failed'])).toBeNull();
		expect(check([])).toBeNull();
	});

	it('melewati run yang tidak completed dan sel tanpa nilai', () => {
		const runs = [
			run(5, { status: 'running' }),
			run(4, { status: 'abandoned' }),
			run(3),
			run(2, { hash_matches_current: false }),
			run(1)
		];
		// Run 5 dan 4 diabaikan; run 3 pending (tidak dinilai); yang dibandingkan run 2 dan 1.
		expect(puzzleHighlight(['failed', 'failed', 'pending', 'clean', 'recovered'], runs)).toBe(
			'improving'
		);
		expect(puzzleHighlight(['clean', 'clean', 'absent', 'failed', 'absent'], runs)).toBeNull();
	});
});

describe('runMarkers', () => {
	it('menandai run ditinggalkan, berjalan, dan isi sesi berubah', () => {
		expect(runMarkers(run(1))).toEqual({ abandoned: false, running: false, changed: false });
		expect(runMarkers(run(1, { status: 'abandoned', hash_matches_current: false }))).toEqual({
			abandoned: true,
			running: false,
			changed: true
		});
		expect(runMarkers(run(1, { status: 'running' })).running).toBe(true);
	});
});

describe('runWindow', () => {
	it('menampilkan run terbaru lebih dulu', () => {
		expect(runWindow(10, 0, 4)).toEqual({
			offset: 0,
			start: 0,
			end: 4,
			hasNewer: false,
			hasOlder: true
		});
	});

	it('di tengah ada run lebih baru dan lebih lama', () => {
		expect(runWindow(10, 3, 4)).toMatchObject({ start: 3, end: 7, hasNewer: true, hasOlder: true });
	});

	it('offset dibatasi ke ujung', () => {
		expect(runWindow(10, 99, 4)).toMatchObject({ offset: 6, start: 6, end: 10, hasOlder: false });
		expect(runWindow(10, -2, 4)).toMatchObject({ offset: 0, hasNewer: false });
	});

	it('run lebih sedikit dari lebar jendela', () => {
		expect(runWindow(2, 1, 4)).toEqual({
			offset: 0,
			start: 0,
			end: 2,
			hasNewer: false,
			hasOlder: false
		});
		expect(runWindow(0, 0, 4)).toMatchObject({
			start: 0,
			end: 0,
			hasNewer: false,
			hasOlder: false
		});
	});
});

describe('buildHistoryView', () => {
	it('menyusun baris dan menghitung sorotan', () => {
		const history: Pick<PracticeHistory, 'runs' | 'puzzles'> = {
			runs: [run(2), run(1, { hash_matches_current: false })],
			puzzles: [
				{ position: 1, puzzle_id: 'p:1', set: 'a', results: [clean, recovered] },
				{ position: 2, puzzle_id: 'p:2', set: 'a', results: [failed, failed] },
				{ position: 3, puzzle_id: 'p:3', set: 'b', results: [clean, null] },
				{ position: 4, puzzle_id: 'p:4', set: 'b', results: [recovered, clean] }
			]
		};
		const view = buildHistoryView(history);
		expect(view.rows.map((row) => [row.position, row.highlight])).toEqual([
			[1, 'improving'],
			[2, 'struggling'],
			[3, null],
			[4, 'worsening']
		]);
		expect(view.rows[2]).toMatchObject({
			puzzleId: 'p:3',
			set: 'b',
			outcomes: ['clean', 'absent']
		});
		expect(view.counts).toEqual({ struggling: 1, worsening: 1, improving: 1 });
	});

	it('sesi tanpa run: puzzle tetap tampil tanpa hasil', () => {
		const view = buildHistoryView({
			runs: [],
			puzzles: [{ position: 1, puzzle_id: 'p:1', set: 'a', results: [] }]
		});
		expect(view.rows).toEqual([
			{ position: 1, puzzleId: 'p:1', set: 'a', outcomes: [], highlight: null }
		]);
		expect(view.counts).toEqual({ struggling: 0, worsening: 0, improving: 0 });
	});
});

describe('format', () => {
	it('runOrdinal menomori dari run terlama', () => {
		expect([0, 1, 2].map((i) => runOrdinal(i, 3))).toEqual([3, 2, 1]);
	});

	it('tanggal run dalam bahasa Indonesia', () => {
		const iso = '2026-12-05T11:24:51.34992+07:00';
		expect(formatRunDay(iso, 'Asia/Jakarta')).toBe('5 Des');
		const full = formatRunDate(iso, 'Asia/Jakarta');
		expect(full).toContain('5 Des 2026');
		expect(full).toMatch(/11[.:]24/);
		expect(formatRunDate('bukan tanggal')).toBe('–');
		expect(formatRunDay('bukan tanggal')).toBe('–');
	});
});
