import { describe, expect, it } from 'vitest';
import type { RushLadder, RushMode, RushPuzzle } from '#lib/api/puzzle-rush.ts';
import {
	MAX_PUZZLE_MS,
	MAX_RUN_MS,
	buildRecordRequest,
	createRun,
	currentPuzzle,
	endReason,
	finalizeRun,
	formatRunDate,
	lichessPuzzleUrl,
	newClientRunId,
	parseRunId,
	recordAttempt,
	remainingMs,
	runEndedAt,
	runScore,
	runStrikes,
	skipPuzzle,
	type RushRunState
} from './rules';

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0);

function puzzle(n: number): RushPuzzle {
	return {
		id: `lichess:p${n}`,
		fen: '8/8/8/8/8/8/8/8 w - - 0 1',
		moves: ['a1a2'],
		rating: 600 + n
	};
}

function ladder(mode: RushMode, count = 5): RushLadder {
	return { mode, seed: 42, puzzles: Array.from({ length: count }, (_, i) => puzzle(i + 1)) };
}

function play(run: RushRunState, results: boolean[], start = T0): RushRunState {
	return results.reduce(
		(acc, solved, i) => recordAttempt(acc, solved, 1000, start + (i + 1) * 1000),
		run
	);
}

describe('recordAttempt', () => {
	it('mencatat puzzle yang sedang dimainkan lalu maju', () => {
		const run = recordAttempt(createRun(ladder('survival'), 'id', T0), true, 3200.4, T0 + 3200);
		expect(run.attempts).toEqual([
			{ puzzle_id: 'lichess:p1', solved: true, duration_ms: 3200, at: T0 + 3200 }
		]);
		expect(currentPuzzle(run)?.id).toBe('lichess:p2');
	});

	it('membatasi durasi puzzle ke rentang server', () => {
		const run = createRun(ladder('survival'), 'id', T0);
		expect(recordAttempt(run, true, -5, T0).attempts[0].duration_ms).toBe(0);
		expect(recordAttempt(run, true, MAX_PUZZLE_MS + 1, T0).attempts[0].duration_ms).toBe(
			MAX_PUZZLE_MS
		);
	});

	it('tidak berubah bila tangga sudah habis', () => {
		const run = play(createRun(ladder('survival', 1), 'id', T0), [true]);
		expect(recordAttempt(run, false, 1, T0)).toBe(run);
	});
});

describe('endReason', () => {
	it('berakhir di strike ke-3, bukan sebelumnya', () => {
		const run = createRun(ladder('survival'), 'id', T0);
		expect(endReason(play(run, [false, true, false]), T0)).toBeNull();
		const ended = play(run, [false, true, false, false]);
		expect(endReason(ended, T0)).toBe('strikes');
		expect([runScore(ended), runStrikes(ended)]).toEqual([1, 3]);
	});

	it('blitz berakhir tepat saat waktu habis', () => {
		const run = createRun(ladder('blitz_3m'), 'id', T0);
		expect(endReason(run, T0 + 179_999)).toBeNull();
		expect(endReason(run, T0 + 180_000)).toBe('time');
		expect(remainingMs(run, T0 + 60_000)).toBe(120_000);
		expect(remainingMs(run, T0 + 999_999)).toBe(0);
	});

	it('survival tanpa jam, tapi berakhir sesudah batas 24 jam', () => {
		const run = createRun(ladder('survival'), 'id', T0);
		expect(remainingMs(run, T0)).toBeNull();
		expect(endReason(run, T0 + MAX_RUN_MS - 1)).toBeNull();
		expect(endReason(run, T0 + MAX_RUN_MS)).toBe('expired');
	});

	it('berakhir saat semua puzzle sudah dimainkan atau dilewati', () => {
		const run = createRun(ladder('survival', 2), 'id', T0);
		expect(endReason(skipPuzzle(play(run, [true])), T0)).toBe('exhausted');
	});
});

describe('runEndedAt', () => {
	it('blitz yang habis waktunya berakhir di batas waktu, walau dipulihkan lama sesudahnya', () => {
		const run = play(createRun(ladder('blitz_5m'), 'id', T0), [true]);
		expect(runEndedAt(run, 'time', T0 + 3_600_000)).toBe(T0 + 300_000);
	});

	it('strike dan tangga habis berakhir saat puzzle terakhir dijawab', () => {
		const run = play(createRun(ladder('survival'), 'id', T0), [false, false, false]);
		expect(runEndedAt(run, 'strikes', T0 + 99_000)).toBe(T0 + 3000);
	});

	it('survival yang kedaluwarsa memakai jawaban terakhir dan tidak melewati 24 jam', () => {
		const run = play(createRun(ladder('survival'), 'id', T0), [true]);
		expect(runEndedAt(run, 'expired', T0 + 2 * MAX_RUN_MS)).toBe(T0 + 1000);
		const late = recordAttempt(run, true, 1, T0 + MAX_RUN_MS + 5);
		expect(runEndedAt(late, 'expired', T0 + 2 * MAX_RUN_MS)).toBe(T0 + MAX_RUN_MS);
	});

	it('quit berakhir sekarang, dibatasi batas run', () => {
		const run = createRun(ladder('blitz_3m'), 'id', T0);
		expect(runEndedAt(run, 'quit', T0 + 10_000)).toBe(T0 + 10_000);
		expect(runEndedAt(run, 'quit', T0 + 999_999)).toBe(T0 + 180_000);
	});
});

describe('buildRecordRequest', () => {
	it('null bila belum ada puzzle yang dijawab', () => {
		expect(buildRecordRequest(createRun(ladder('survival'), 'id', T0), T0)).toBeNull();
	});

	it('menyusun payload dengan posisi berurutan dan puzzle rusak terlewati', () => {
		let run = createRun(ladder('blitz_3m'), 'run-1', T0);
		run = recordAttempt(run, true, 4000, T0 + 4000);
		run = skipPuzzle(run);
		run = recordAttempt(run, false, 9000, T0 + 13_000);
		expect(buildRecordRequest(run, T0 + 180_000)).toEqual({
			client_run_id: 'run-1',
			mode: 'blitz_3m',
			seed: 42,
			started_at: '2026-12-05T09:00:00.000Z',
			ended_at: '2026-12-05T09:03:00.000Z',
			puzzles: [
				{ position: 1, puzzle_id: 'lichess:p1', solved: true, duration_ms: 4000 },
				{ position: 2, puzzle_id: 'lichess:p3', solved: false, duration_ms: 9000 }
			]
		});
	});
});

describe('newClientRunId', () => {
	it('memakai randomUUID bila ada', () => {
		const source = { randomUUID: () => 'uuid-x', getRandomValues: () => new Uint8Array() };
		expect(newClientRunId(source as unknown as Crypto)).toBe('uuid-x');
	});

	it('membuat UUID v4 dari getRandomValues di luar secure context', () => {
		const source = { getRandomValues: <T extends ArrayBufferView>(array: T) => array };
		const id = newClientRunId(source);
		expect(id).toBe('00000000-0000-4000-8000-000000000000');
	});
});

describe('lichessPuzzleUrl', () => {
	it('memetakan ID lichess ke halaman training', () => {
		expect(lichessPuzzleUrl('lichess:00sHx')).toBe('https://lichess.org/training/00sHx');
		expect(lichessPuzzleUrl('other-source:abc')).toBeNull();
	});
});

describe('formatRunDate', () => {
	it('menampilkan tanggal dan jam, atau tanda pisah bila tidak terbaca', () => {
		expect(formatRunDate('2026-12-05T09:03:00Z', 'UTC')).toMatch(/^5 Des 2026,? 09[.:]03$/);
		expect(formatRunDate('bukan tanggal')).toBe('–');
	});
});

describe('parseRunId', () => {
	it('hanya menerima bilangan bulat positif', () => {
		expect(parseRunId('7')).toBe(7);
		expect(parseRunId('0')).toBeNull();
		expect(parseRunId('-1')).toBeNull();
		expect(parseRunId('1.5')).toBeNull();
		expect(parseRunId('99999999999999999999')).toBeNull();
		expect(parseRunId(null)).toBeNull();
	});
});

describe('finalizeRun', () => {
	it('blitz yang dipulihkan sesudah waktu habis memakai batas waktu sebagai ended_at', () => {
		const run = play(createRun(ladder('blitz_3m'), 'id', T0), [true, false]);
		const { endedAt, request } = finalizeRun(run, 'time', T0 + 3_600_000);
		expect(endedAt).toBe(T0 + 180_000);
		expect(request?.ended_at).toBe('2026-12-05T09:03:00.000Z');
		expect(request?.puzzles).toHaveLength(2);
	});
});
