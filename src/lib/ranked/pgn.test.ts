import { describe, expect, it } from 'vitest';
import type { RankedGame } from '#lib/api/ranked.ts';
import { rankedGamePgn, storedRankedPgn } from './pgn.ts';

const CHALLENGE = { stage: 'knight' as const, initial_ms: 180_000, increment_ms: 2_000 };

function game(overrides: Partial<RankedGame> = {}): RankedGame {
	return {
		game_number: 4,
		player_color: 'black',
		maia_elo: 900,
		rating_before: 820,
		rating_delta: 10,
		rating_after: 830,
		rating_rule: 'fixed-10',
		status: 'rated',
		result: 'win',
		termination: 'resign',
		moves: ['e2e4', 'e7e5'],
		move_times_ms: [1_000, 2_000],
		started_at: '2026-12-08T10:00:00Z',
		ended_at: '2026-12-08T10:03:00Z',
		...overrides
	};
}

describe('rankedGamePgn', () => {
	it('tag dari tahap dan game', () => {
		const pgn = rankedGamePgn(CHALLENGE, game());
		expect(pgn).toContain('[Event "Skaq+ Ranked · Tahap Kuda"]');
		expect(pgn).toContain('[Round "4"]');
		expect(pgn).toContain('[White "Maia 900"]');
		expect(pgn).toContain('[BlackElo "820"]');
		expect(pgn).toContain('[Result "0-1"]');
		expect(pgn).toContain('[TimeControl "180+2"]');
	});
});

describe('storedRankedPgn', () => {
	it('memakai PGN tersimpan', () => {
		expect(storedRankedPgn(CHALLENGE, game({ pgn: 'tersimpan' }))).toBe('tersimpan');
		expect(storedRankedPgn(CHALLENGE, game({ pgn: null }))).toBeNull();
	});

	it('game yang dinilai sebelum PGN disimpan dibentuk dari datanya', () => {
		expect(storedRankedPgn(CHALLENGE, game())).toBe(rankedGamePgn(CHALLENGE, game()));
	});

	it('game berjalan tidak punya PGN', () => {
		expect(storedRankedPgn(CHALLENGE, game({ status: 'in_progress', result: null }))).toBeNull();
	});
});
