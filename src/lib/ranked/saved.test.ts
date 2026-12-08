import { describe, expect, it } from 'vitest';
import { TIME_CONTROLS } from '#lib/chess/clock.ts';
import { createGame } from '#lib/chess/saved-game.ts';
import { restoreRankedGame, serializeRankedGame, type RankedGameRecord } from './saved.ts';

function record(overrides: Partial<RankedGameRecord> = {}): RankedGameRecord {
	const game = createGame({ playerColor: 'white', elo: 800, timeControl: TIME_CONTROLS[4] }, 0);
	game.chess.move('e4');
	game.moveTimesMs.push(1_500);
	return { challengeId: 2, gameNumber: 3, game, pendingFinish: null, ...overrides };
}

describe('serializeRankedGame / restoreRankedGame', () => {
	it('memulihkan tahap, nomor game, partai, dan hasil yang belum tercatat', () => {
		const original = record({
			pendingFinish: {
				result: 'loss',
				termination: 'resign',
				moves: ['e2e4'],
				move_times_ms: [1_500]
			}
		});
		const restored = restoreRankedGame(serializeRankedGame(original), 0);
		expect(restored).toMatchObject({
			challengeId: 2,
			gameNumber: 3,
			pendingFinish: original.pendingFinish
		});
		expect(restored?.game.chess.fen()).toBe(original.game.chess.fen());
		expect(restored?.game.settings).toEqual(original.game.settings);
	});

	it('data kosong, rusak, atau versi lain', () => {
		expect(restoreRankedGame(null)).toBeNull();
		expect(restoreRankedGame('{')).toBeNull();
		const saved = JSON.parse(serializeRankedGame(record())) as Record<string, unknown>;
		expect(restoreRankedGame(JSON.stringify({ ...saved, version: 2 }))).toBeNull();
		expect(restoreRankedGame(JSON.stringify({ ...saved, challengeId: 0 }))).toBeNull();
		expect(restoreRankedGame(JSON.stringify({ ...saved, game: '{}' }))).toBeNull();
	});

	it('hasil tersimpan yang tidak sah', () => {
		const saved = JSON.parse(serializeRankedGame(record())) as Record<string, unknown>;
		const invalid = { result: 'win', termination: 'abandoned', moves: [], move_times_ms: [] };
		expect(restoreRankedGame(JSON.stringify({ ...saved, pendingFinish: invalid }))).toBeNull();
		expect(restoreRankedGame(JSON.stringify({ ...saved, pendingFinish: 'kalah' }))).toBeNull();
	});
});
