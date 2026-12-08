import { describe, expect, it } from 'vitest';
import type { RankedGame } from '#lib/api/ranked.ts';
import { TIME_CONTROLS } from '#lib/chess/clock.ts';
import { createGame, type GameState } from '#lib/chess/saved-game.ts';
import {
	abandonRequest,
	endingRequest,
	formatRankedDate,
	gameResultLabel,
	parseRankedGameRef,
	rankedErrorMessage,
	rankedGameSettings,
	resignRequest,
	resumeAction
} from './flow.ts';
import { GameConflictError } from './local.ts';
import type { RankedGameRecord } from './saved.ts';

function game(overrides: Partial<RankedGame> = {}): RankedGame {
	return {
		game_number: 1,
		player_color: 'white',
		maia_elo: 600,
		rating_before: 600,
		rating_delta: null,
		rating_after: null,
		rating_rule: null,
		status: 'in_progress',
		result: null,
		termination: null,
		moves: [],
		move_times_ms: [],
		started_at: '2026-12-08T10:00:00Z',
		ended_at: null,
		...overrides
	};
}

/** Partai dengan langkah SAN `moves`, lama tiap ply 1000 ms. */
function played(moves: string[], playerColor: 'white' | 'black' = 'white'): GameState {
	const state = createGame({ playerColor, elo: 600, timeControl: TIME_CONTROLS[0] }, 0);
	for (const san of moves) {
		state.chess.move(san);
		state.moveTimesMs.push(1_000);
	}
	return state;
}

function stored(overrides: Partial<RankedGameRecord> = {}): RankedGameRecord {
	return { challengeId: 3, gameNumber: 1, game: played([]), pendingFinish: null, ...overrides };
}

const FOOLS_MATE = ['f3', 'e5', 'g4', 'Qh4#'];

describe('rankedGameSettings', () => {
	it('warna dan level dari game, jam preset dari tahap', () => {
		const settings = rankedGameSettings(
			{ initial_ms: 600_000, increment_ms: 5_000 },
			{ player_color: 'black', maia_elo: 900 }
		);
		expect(settings).toEqual({ playerColor: 'black', elo: 900, timeControl: TIME_CONTROLS[4] });
		expect(settings?.timeControl).toBe(TIME_CONTROLS[4]);
	});

	it('menolak jam yang bukan preset', () => {
		expect(rankedGameSettings({ initial_ms: 240_000, increment_ms: 0 }, game())).toBeNull();
	});
});

describe('body finish', () => {
	it('skakmat: hasil, cara berakhir, langkah UCI, dan lama tiap ply', () => {
		expect(endingRequest(played(FOOLS_MATE, 'black'))).toEqual({
			result: 'win',
			termination: 'checkmate',
			moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
			move_times_ms: [1_000, 1_000, 1_000, 1_000]
		});
		expect(endingRequest(played(FOOLS_MATE, 'white'))?.result).toBe('loss');
	});

	it('partai yang masih berjalan belum punya hasil', () => {
		expect(endingRequest(played(['e4']))).toBeNull();
	});

	it('waktu habis: kalah, atau remis bila lawan tidak punya bahan skakmat', () => {
		const flagged = { ...played(['e4']), flagged: 'white' as const };
		expect(endingRequest(flagged)).toMatchObject({ result: 'loss', termination: 'timeout' });

		const bare = createGame({ playerColor: 'white', elo: 600, timeControl: TIME_CONTROLS[0] }, 0);
		bare.chess.load('8/8/8/8/8/8/k7/4K2Q b - - 0 1');
		expect(endingRequest({ ...bare, flagged: 'white' })).toMatchObject({
			result: 'draw',
			termination: 'timeout_insufficient'
		});
	});

	it('menyerah dan partai yang hilang dihitung kalah', () => {
		expect(resignRequest(played(['e4', 'e5']))).toEqual({
			result: 'loss',
			termination: 'resign',
			moves: ['e2e4', 'e7e5'],
			move_times_ms: [1_000, 1_000]
		});
		expect(abandonRequest()).toEqual({
			result: 'loss',
			termination: 'abandoned',
			moves: [],
			move_times_ms: []
		});
	});
});

describe('resumeAction', () => {
	const challenge = (games: RankedGame[]) => ({ id: 3, games });

	it('lanjutkan partai game yang berjalan', () => {
		expect(resumeAction(challenge([game()]), stored())).toEqual({ kind: 'resume', gameNumber: 1 });
	});

	it('catat hasil yang belum tersimpan', () => {
		const pending = stored({ pendingFinish: abandonRequest() });
		expect(resumeAction(challenge([game()]), pending)).toEqual({ kind: 'finish', gameNumber: 1 });
	});

	it('game berjalan tanpa partai di perangkat, atau partai milik game lain', () => {
		expect(resumeAction(challenge([game()]), null)).toEqual({ kind: 'lost', gameNumber: 1 });
		expect(resumeAction(challenge([game()]), stored({ challengeId: 9 }))).toEqual({
			kind: 'lost',
			gameNumber: 1
		});
	});

	it('tanpa game berjalan, partai di perangkat sudah basi', () => {
		const done = game({ status: 'rated', result: 'win', termination: 'checkmate' });
		expect(resumeAction(challenge([done]), stored())).toEqual({ kind: 'none', discardLocal: true });
		expect(resumeAction(challenge([]), null)).toEqual({ kind: 'none', discardLocal: false });
	});
});

describe('label', () => {
	it('hasil game beserta cara berakhir, skakmat tanpa label', () => {
		expect(gameResultLabel({ result: 'win', termination: 'checkmate' })).toBe('Menang');
		expect(gameResultLabel({ result: 'loss', termination: 'abandoned' })).toBe('Kalah · ditinggal');
		expect(gameResultLabel({ result: null, termination: null })).toBeNull();
	});

	it('pesan galat Ranked dipakai apa adanya', () => {
		expect(rankedErrorMessage(new GameConflictError())).toBe(
			'Game ini sudah tercatat dengan hasil lain.'
		);
	});

	it('tanggal riwayat', () => {
		expect(formatRankedDate('2026-12-08T10:00:00Z', 'Asia/Jakarta')).toBe('8 Des 2026');
		expect(formatRankedDate('bukan tanggal')).toBe('–');
	});
});

describe('parseRankedGameRef', () => {
	it('tahap dan nomor game yang sah', () => {
		expect(parseRankedGameRef('3', '12')).toEqual({ challengeId: 3, gameNumber: 12 });
	});

	it.each([
		[null, '1'],
		['1', null],
		['', '1'],
		['0', '1'],
		['1', '-2'],
		['1', '01'],
		['abc', '1'],
		['1.5', '1'],
		['99999999999999999999', '1']
	])('c=%s, g=%s → null', (c, g) => {
		expect(parseRankedGameRef(c, g)).toBeNull();
	});
});
