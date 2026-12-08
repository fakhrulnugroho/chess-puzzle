import { describe, expect, it } from 'vitest';
import type { RankedChallenge, RankedGame } from '#lib/api/ranked.ts';
import {
	currentRating,
	maiaEloFor,
	pickColor,
	rateGame,
	RATING_DELTA,
	signedDelta,
	summarize
} from './rating.ts';

function game(overrides: Partial<RankedGame>): RankedGame {
	return {
		game_number: 1,
		player_color: 'white',
		maia_elo: 800,
		rating_before: 800,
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

function rated(number: number, result: RankedGame['result'], before: number, after: number) {
	return game({
		game_number: number,
		status: 'rated',
		result,
		termination: result === 'draw' ? 'stalemate' : 'checkmate',
		rating_before: before,
		rating_delta: after - before,
		rating_after: after,
		rating_rule: 'fixed-10'
	});
}

const CHALLENGE: RankedChallenge = {
	id: 1,
	stage: 'knight',
	start_rating: 800,
	target_rating: 1200,
	initial_ms: 600_000,
	increment_ms: 5_000,
	model_version: 'abc',
	status: 'active',
	created_at: '2026-12-08T10:00:00Z',
	ended_at: null,
	games: []
};

describe('rateGame', () => {
	it('menang +10, kalah −10, remis 0', () => {
		expect(rateGame('win', 900, 800)).toBe(10);
		expect(rateGame('loss', 900, 800)).toBe(-10);
		expect(rateGame('draw', 900, 800)).toBe(0);
		expect(RATING_DELTA).toEqual({ win: 10, draw: 0, loss: -10 });
	});

	it('kekalahan di batas bawah tahap tidak menurunkan rating', () => {
		expect(rateGame('loss', 800, 800)).toBe(0);
		expect(rateGame('loss', 805, 800)).toBe(-5);
		expect(rateGame('win', 800, 800)).toBe(10);
	});
});

describe('maiaEloFor', () => {
	it('level terdekat, setengah dibulatkan ke atas', () => {
		expect(maiaEloFor(800)).toBe(800);
		expect(maiaEloFor(1449)).toBe(1400);
		expect(maiaEloFor(1450)).toBe(1500);
		expect(maiaEloFor(790)).toBe(800);
	});

	it('dalam batas level Maia 600–2600', () => {
		expect(maiaEloFor(500)).toBe(600);
		expect(maiaEloFor(2700)).toBe(2600);
	});
});

describe('pickColor', () => {
	it('sesudah dua warna sama, warna lain yang dipilih', () => {
		expect(pickColor(['white', 'white', 'black'], () => 0)).toBe('black');
		expect(pickColor(['black', 'black'], () => 0)).toBe('white');
	});

	it('diundi dengan bobot ke warna yang jarang', () => {
		// 3 putih, 1 hitam di riwayat: putih berbobot 2, hitam berbobot 4 dari total 6.
		const recent = ['white', 'black', 'white', 'white'] as const;
		const draws: number[] = [];
		const intN = (n: number) => {
			draws.push(n);
			return 0;
		};
		expect(pickColor(recent, intN)).toBe('white');
		expect(draws).toEqual([6]);
		expect(pickColor(recent, () => 1)).toBe('white');
		expect(pickColor(recent, () => 2)).toBe('black');
		expect(pickColor(recent, () => 5)).toBe('black');
	});

	it('tanpa riwayat, kedua warna sama berbobot', () => {
		expect(pickColor([], () => 0)).toBe('white');
		expect(pickColor([], () => 1)).toBe('black');
	});

	it('hanya lima game terakhir yang ditimbang', () => {
		const recent = ['white', 'black', 'white', 'black', 'white', 'white', 'white'] as const;
		const draws: number[] = [];
		pickColor(recent, (n) => {
			draws.push(n);
			return 0;
		});
		expect(draws).toEqual([7]);
	});
});

describe('currentRating dan summarize', () => {
	it('rating awal tahap bila belum ada game dinilai', () => {
		expect(currentRating({ ...CHALLENGE, games: [game({})] })).toBe(800);
	});

	it('rating game terakhir yang dinilai, puncak, dan kemajuan', () => {
		const challenge = {
			...CHALLENGE,
			games: [
				rated(1, 'win', 800, 810),
				rated(2, 'win', 810, 820),
				rated(3, 'loss', 820, 810),
				rated(4, 'draw', 810, 810),
				game({ game_number: 5, rating_before: 810 })
			]
		};
		expect(currentRating(challenge)).toBe(810);
		expect(summarize(challenge)).toEqual({
			games: 5,
			wins: 2,
			losses: 1,
			draws: 1,
			current: 810,
			peak: 820,
			progress: 3
		});
	});
});

describe('signedDelta', () => {
	it('bertanda', () => {
		expect(signedDelta(10)).toBe('+10');
		expect(signedDelta(-10)).toBe('−10');
		expect(signedDelta(0)).toBe('±0');
	});
});
