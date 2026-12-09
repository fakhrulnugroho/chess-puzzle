import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { FinishRankedGameRequest, GameAnalysis, RankedStage } from '#lib/api/ranked.ts';
import { openPuzzleDb, type PuzzleDatabase } from '#lib/storage/db.ts';
import {
	ChallengeActiveError,
	ChallengeNotActiveError,
	createLocalRankedApi,
	GameConflictError,
	GameInProgressError,
	InvalidRankedRequestError,
	RankedNotFoundError,
	StageLockedError,
	StagePassedError
} from './local.ts';

let databases: PuzzleDatabase[] = [];
let counter = 0;

afterEach(() => {
	for (const db of databases) db.close();
	databases = [];
});

function setup(intN: (n: number) => number = () => 0) {
	const name = `ranked-${++counter}`;
	let connection: Promise<PuzzleDatabase> | undefined;
	const db = () =>
		(connection ??= openPuzzleDb(name).then((opened) => {
			databases.push(opened);
			return opened;
		}));
	return createLocalRankedApi({ db, intN, now: () => new Date('2026-12-08T10:00:00Z') });
}

/** Jam 10+5, salah satu preset. */
const CLOCK = { initial_ms: 600_000, increment_ms: 5_000 };

const WIN: FinishRankedGameRequest = {
	result: 'win',
	termination: 'checkmate',
	moves: ['e2e4', 'e7e5'],
	move_times_ms: [1_000, 2_000]
};
const LOSS: FinishRankedGameRequest = { ...WIN, result: 'loss', termination: 'resign' };
const DRAW: FinishRankedGameRequest = { ...WIN, result: 'draw', termination: 'threefold' };

type Api = ReturnType<typeof setup>;

/** Mainkan satu game tahap `id` dengan hasil `request`. */
async function play(api: Api, id: number, request: FinishRankedGameRequest) {
	const { game } = await api.startGame(id);
	return api.finishGame(id, game.game_number, request);
}

/** Loloskan tahap `stage` dengan menang beruntun. */
async function pass(api: Api, stage: RankedStage) {
	const challenge = await api.create({ stage, ...CLOCK });
	const wins = (challenge.target_rating - challenge.start_rating) / 10;
	for (let i = 0; i < wins; i++) await play(api, challenge.id, WIN);
	return api.get(challenge.id);
}

describe('create', () => {
	it('memulai Pion dari 600 dengan target 800', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		expect(challenge).toMatchObject({
			stage: 'pawn',
			start_rating: 600,
			target_rating: 800,
			...CLOCK,
			status: 'active',
			ended_at: null,
			games: []
		});
		expect(await api.getActive()).toEqual(challenge);
	});

	it('menolak jam yang bukan preset dan tahap yang tidak dikenal', async () => {
		const api = setup();
		await expect(
			api.create({ stage: 'pawn', initial_ms: 240_000, increment_ms: 0 })
		).rejects.toBeInstanceOf(InvalidRankedRequestError);
		await expect(api.create({ stage: 'emperor' as RankedStage, ...CLOCK })).rejects.toBeInstanceOf(
			InvalidRankedRequestError
		);
		expect(await api.list()).toEqual([]);
	});

	it('menolak tahap terkunci', async () => {
		const api = setup();
		await expect(api.create({ stage: 'knight', ...CLOCK })).rejects.toBeInstanceOf(
			StageLockedError
		);
	});

	it('hanya satu tahap berjalan', async () => {
		const api = setup();
		const first = await api.create({ stage: 'pawn', ...CLOCK });
		const error = await api.create({ stage: 'pawn', ...CLOCK }).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ChallengeActiveError);
		expect((error as ChallengeActiveError).activeId).toBe(first.id);
	});

	it('tahap yang sudah lolos tidak bisa dimulai lagi, tahap berikutnya terbuka', async () => {
		const api = setup();
		await pass(api, 'pawn');
		await expect(api.create({ stage: 'pawn', ...CLOCK })).rejects.toBeInstanceOf(StagePassedError);
		const knight = await api.create({ stage: 'knight', ...CLOCK });
		expect(knight).toMatchObject({ start_rating: 800, target_rating: 1200 });
	});
});

describe('startGame', () => {
	it('mencatat game berjalan dengan rating sekarang dan level Maia terdekat', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const { game, challenge: updated } = await api.startGame(challenge.id);
		expect(game).toMatchObject({
			game_number: 1,
			player_color: 'white',
			maia_elo: 600,
			rating_before: 600,
			status: 'in_progress',
			rating_delta: null,
			result: null
		});
		expect(updated.games).toEqual([game]);
		expect((await api.get(challenge.id)).games).toEqual([game]);
	});

	it('menolak game kedua selama game pertama berjalan', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		await api.startGame(challenge.id);
		const error = await api.startGame(challenge.id).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(GameInProgressError);
		expect((error as GameInProgressError).gameNumber).toBe(1);
	});

	it('game berikutnya memakai rating game terakhir dan warnanya tidak tiga kali sama', async () => {
		const api = setup(() => 0);
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const colors: string[] = [];
		for (let i = 0; i < 4; i++) {
			const { game } = await api.startGame(challenge.id);
			colors.push(game.player_color);
			expect(game.rating_before).toBe(600 + i * 10);
			await api.finishGame(challenge.id, game.game_number, WIN);
		}
		expect(colors).toEqual(['white', 'white', 'black', 'white']);
		const { game } = await api.startGame(challenge.id);
		expect(game).toMatchObject({ rating_before: 640, maia_elo: 600 });
	});

	it('tahap yang tidak ada atau sudah berakhir', async () => {
		const api = setup();
		await expect(api.startGame(99)).rejects.toBeInstanceOf(RankedNotFoundError);
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		await api.abandon(challenge.id);
		await expect(api.startGame(challenge.id)).rejects.toBeInstanceOf(ChallengeNotActiveError);
	});
});

describe('finishGame', () => {
	it('menilai langsung dengan aturan fixed-10 dan menyimpan langkahnya', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const win = await play(api, challenge.id, WIN);
		expect(win.game).toMatchObject({
			status: 'rated',
			result: 'win',
			termination: 'checkmate',
			rating_before: 600,
			rating_delta: 10,
			rating_after: 610,
			rating_rule: 'fixed-10',
			moves: WIN.moves,
			move_times_ms: WIN.move_times_ms,
			ended_at: '2026-12-08T10:00:00.000Z'
		});
		expect(win.game.pgn).toContain('[Event "Skaq+ Ranked · Tahap Pion"]');
		expect(win.game.pgn).toContain('[Round "1"]');
		expect(win.game.pgn).toContain('[TimeControl "600+5"]');
		expect(win.game.pgn).toContain('1. e4 {[%clk 0:10:00]} e5 {[%clk 0:10:03]}');
		expect((await api.get(challenge.id)).games[0].pgn).toBe(win.game.pgn);
		expect((await play(api, challenge.id, DRAW)).game).toMatchObject({
			rating_delta: 0,
			rating_after: 610
		});
		expect((await play(api, challenge.id, LOSS)).game).toMatchObject({
			rating_delta: -10,
			rating_after: 600
		});
	});

	it('rating tidak turun di bawah awal tahap', async () => {
		const api = setup();
		await pass(api, 'pawn');
		const knight = await api.create({ stage: 'knight', ...CLOCK });
		const { game } = await play(api, knight.id, LOSS);
		expect(game).toMatchObject({ rating_before: 800, rating_delta: 0, rating_after: 800 });
	});

	it('tahap lolos tepat saat rating mencapai target', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		for (let i = 0; i < 19; i++) await play(api, challenge.id, WIN);
		expect((await api.get(challenge.id)).status).toBe('active');
		const last = await play(api, challenge.id, WIN);
		expect(last.game.rating_after).toBe(800);
		expect(last.challenge).toMatchObject({
			status: 'completed',
			ended_at: '2026-12-08T10:00:00.000Z'
		});
		expect(await api.getActive()).toBeNull();
		await expect(api.startGame(challenge.id)).rejects.toBeInstanceOf(ChallengeNotActiveError);
	});

	it('finish ulang dengan hasil sama tidak mengubah apa pun, hasil lain ditolak', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const first = await play(api, challenge.id, WIN);
		const again = await api.finishGame(challenge.id, 1, WIN);
		expect(again).toEqual(first);
		await expect(api.finishGame(challenge.id, 1, LOSS)).rejects.toBeInstanceOf(GameConflictError);
		expect((await api.get(challenge.id)).games[0].rating_after).toBe(610);
	});

	it('finish ulang game yang meloloskan tahap tetap aman', async () => {
		const api = setup();
		const passed = await pass(api, 'pawn');
		const last = passed.games[passed.games.length - 1];
		const again = await api.finishGame(passed.id, last.game_number, WIN);
		expect(again.challenge.status).toBe('completed');
	});

	it('menolak hasil yang tidak cocok dengan cara berakhir', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		await api.startGame(challenge.id);
		await expect(
			api.finishGame(challenge.id, 1, { ...WIN, termination: 'stalemate' })
		).rejects.toBeInstanceOf(InvalidRankedRequestError);
		await expect(
			api.finishGame(challenge.id, 1, { ...WIN, move_times_ms: [1_000] })
		).rejects.toBeInstanceOf(InvalidRankedRequestError);
		await expect(
			api.finishGame(challenge.id, 1, { ...WIN, moves: ['e4', 'e5'] })
		).rejects.toBeInstanceOf(InvalidRankedRequestError);
	});

	it('game yang tidak ada', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		await expect(api.finishGame(challenge.id, 1, WIN)).rejects.toBeInstanceOf(RankedNotFoundError);
	});

	it('partai yang hilang dicatat kalah sebagai abandoned', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		await play(api, challenge.id, WIN);
		const { game } = await play(api, challenge.id, {
			result: 'loss',
			termination: 'abandoned',
			moves: [],
			move_times_ms: []
		});
		expect(game).toMatchObject({ termination: 'abandoned', rating_delta: -10, rating_after: 600 });
	});
});

describe('abandon', () => {
	it('mengakhiri tahap; game berjalan dicatat kalah; tahap bisa dimulai lagi dari awal', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		await play(api, challenge.id, WIN);
		await play(api, challenge.id, WIN);
		await api.startGame(challenge.id);

		const ended = await api.abandon(challenge.id);
		expect(ended).toMatchObject({ status: 'abandoned', ended_at: '2026-12-08T10:00:00.000Z' });
		expect(ended.games[2]).toMatchObject({
			status: 'rated',
			result: 'loss',
			termination: 'abandoned',
			rating_after: 610
		});
		expect(ended.games[2].pgn).toContain('[Termination "Abandoned"]');
		expect(await api.getActive()).toBeNull();
		await expect(api.abandon(challenge.id)).rejects.toBeInstanceOf(ChallengeNotActiveError);

		const retry = await api.create({ stage: 'pawn', ...CLOCK });
		expect(retry.id).not.toBe(challenge.id);
		expect((await api.startGame(retry.id)).game.rating_before).toBe(600);
	});

	it('tahap yang tidak ada', async () => {
		await expect(setup().abandon(5)).rejects.toBeInstanceOf(RankedNotFoundError);
	});
});

describe('list', () => {
	it('yang terbaru dulu', async () => {
		const api = setup();
		const first = await api.create({ stage: 'pawn', ...CLOCK });
		await api.abandon(first.id);
		const second = await api.create({ stage: 'pawn', ...CLOCK });
		expect((await api.list()).map((challenge) => challenge.id)).toEqual([second.id, first.id]);
	});
});

describe('saveAnalysis', () => {
	const analysis = (positions: number): GameAnalysis => ({
		version: 'sf19-lite-n200000-lichess-v2',
		engine: 'Stockfish 19 lite',
		nodes: 200_000,
		evals: Array.from({ length: positions }, () => ({ cp: 0 })),
		best: Array.from({ length: positions }, () => 'e2e4'),
		analyzed_at: '2026-12-08T10:05:00.000Z'
	});

	it('menyimpan analisis di game tanpa mengubah rating dan hasil', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const { game } = await play(api, challenge.id, WIN);

		const saved = await api.saveAnalysis(challenge.id, game.game_number, analysis(3));
		expect(saved.game.analysis).toEqual(analysis(3));
		expect(saved.game).toMatchObject({ rating_after: 610, rating_rule: 'fixed-10', result: 'win' });

		const stored = (await api.get(challenge.id)).games[0];
		expect(stored.analysis).toEqual(analysis(3));
		expect(stored.pgn).toBe(game.pgn);
	});

	it('tidak menimpa analisis yang sudah ada', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const { game } = await play(api, challenge.id, WIN);
		await api.saveAnalysis(challenge.id, game.game_number, analysis(3));

		const other = { ...analysis(3), nodes: 1_000 };
		const again = await api.saveAnalysis(challenge.id, game.game_number, other);
		expect(again.game.analysis?.nodes).toBe(200_000);
	});

	it('boleh untuk tahap yang sudah berakhir', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const { game } = await play(api, challenge.id, LOSS);
		await api.abandon(challenge.id);

		const saved = await api.saveAnalysis(challenge.id, game.game_number, analysis(3));
		expect(saved.challenge.status).toBe('abandoned');
		expect(saved.game.analysis).toBeDefined();
	});

	it('menolak game yang belum selesai, jumlah posisi yang salah, dan yang tidak ada', async () => {
		const api = setup();
		const challenge = await api.create({ stage: 'pawn', ...CLOCK });
		const running = await api.startGame(challenge.id);
		await expect(
			api.saveAnalysis(challenge.id, running.game.game_number, analysis(1))
		).rejects.toBeInstanceOf(InvalidRankedRequestError);

		await api.finishGame(challenge.id, running.game.game_number, WIN);
		await expect(
			api.saveAnalysis(challenge.id, running.game.game_number, analysis(2))
		).rejects.toBeInstanceOf(InvalidRankedRequestError);
		await expect(api.saveAnalysis(challenge.id, 9, analysis(3))).rejects.toBeInstanceOf(
			RankedNotFoundError
		);
		await expect(api.saveAnalysis(99, 1, analysis(3))).rejects.toBeInstanceOf(RankedNotFoundError);
		expect((await api.get(challenge.id)).games[0].analysis).toBeUndefined();
	});
});
