import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { TIME_CONTROLS } from '#lib/chess/clock.ts';
import { createGame, type GameState } from '#lib/chess/saved-game.ts';
import { openPuzzleDb, type PuzzleDatabase } from '#lib/storage/db.ts';
import {
	createLocalMaiaGamesApi,
	MaiaGameNotFoundError,
	MaiaGameRejectedError,
	maiaGamePgn,
	maiaGameRequest
} from './games.ts';

let databases: PuzzleDatabase[] = [];
let counter = 0;

afterEach(() => {
	for (const db of databases) db.close();
	databases = [];
});

function setup() {
	const name = `maia-games-${++counter}`;
	let connection: Promise<PuzzleDatabase> | undefined;
	const db = () =>
		(connection ??= openPuzzleDb(name).then((opened) => {
			databases.push(opened);
			return opened;
		}));
	return createLocalMaiaGamesApi({ db });
}

/** Partai dengan langkah SAN `moves`, lama tiap ply 1000 ms, mulai pada 2026-12-08 10:00 UTC. */
function played(moves: string[], id = 'partai-1'): GameState {
	const startedAt = Date.parse('2026-12-08T10:00:00Z');
	const state = createGame(
		{ playerColor: 'black', elo: 1500, timeControl: TIME_CONTROLS[1] },
		startedAt,
		id
	);
	for (const san of moves) {
		state.chess.move(san);
		state.moveTimesMs.push(1_000);
	}
	return state;
}

const FOOLS_MATE = ['f3', 'e5', 'g4', 'Qh4#'];
const ENDED_AT = Date.parse('2026-12-08T10:05:00Z');

describe('maiaGameRequest', () => {
	it('partai skakmat: hasil dari sudut pandang pemain, langkah UCI, dan waktunya', () => {
		expect(maiaGameRequest(played(FOOLS_MATE), ENDED_AT)).toEqual({
			client_game_id: 'partai-1',
			player_color: 'black',
			maia_elo: 1500,
			initial_ms: 300_000,
			increment_ms: 0,
			result: 'win',
			termination: 'checkmate',
			moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
			move_times_ms: [1_000, 1_000, 1_000, 1_000],
			started_at: '2026-12-08T10:00:00.000Z',
			ended_at: '2026-12-08T10:05:00.000Z'
		});
	});

	it('waktu habis', () => {
		const state = { ...played(['e4']), flagged: 'black' as const };
		expect(maiaGameRequest(state, ENDED_AT)).toMatchObject({
			result: 'loss',
			termination: 'timeout'
		});
	});

	it('partai tanpa batas waktu', () => {
		const state = played(FOOLS_MATE);
		state.settings = { ...state.settings, timeControl: null };
		expect(maiaGameRequest(state, ENDED_AT)).toMatchObject({
			initial_ms: null,
			increment_ms: null
		});
	});

	it('partai yang masih berjalan → null', () => {
		expect(maiaGameRequest(played(['e4', 'e5']), ENDED_AT)).toBeNull();
	});
});

describe('maiaGamePgn', () => {
	it('PGN main bebas tanpa rating pemain', () => {
		const request = maiaGameRequest(played(FOOLS_MATE), ENDED_AT);
		const pgn = request ? maiaGamePgn(request) : null;
		expect(pgn).toContain('[Event "Skaq+ Lawan Maia"]');
		expect(pgn).toContain('[White "Maia 1500"]');
		expect(pgn).toContain('[BlackElo "?"]');
		expect(pgn).toContain('[TimeControl "300+0"]');
		expect(pgn).toContain('Qh4# {[%clk 0:04:58]} 0-1');
	});
});

describe('createLocalMaiaGamesApi', () => {
	it('mencatat partai beserta PGN-nya', async () => {
		const api = setup();
		const request = maiaGameRequest(played(FOOLS_MATE), ENDED_AT);
		if (!request) throw new Error('partai belum selesai');

		const saved = await api.record(request);

		expect(saved).toMatchObject({ ...request, id: 1 });
		expect(saved.pgn).toBe(maiaGamePgn(request));
		expect(await api.list()).toEqual([saved]);
	});

	it('partai yang sama tidak dicatat dua kali', async () => {
		const api = setup();
		const request = maiaGameRequest(played(FOOLS_MATE), ENDED_AT);
		if (!request) throw new Error('partai belum selesai');

		const first = await api.record(request);
		const again = await api.record({ ...request, ended_at: '2026-12-08T11:00:00.000Z' });

		expect(again).toEqual(first);
		expect(await api.list()).toHaveLength(1);
	});

	it('mengambil satu partai lewat id', async () => {
		const api = setup();
		const request = maiaGameRequest(played(FOOLS_MATE), ENDED_AT);
		if (!request) throw new Error('partai belum selesai');

		const saved = await api.record(request);

		expect(await api.get(saved.id)).toEqual(saved);
		await expect(api.get(saved.id + 1)).rejects.toBeInstanceOf(MaiaGameNotFoundError);
	});

	it('yang terbaru dulu', async () => {
		const api = setup();
		for (const id of ['a', 'b']) {
			const request = maiaGameRequest(played(FOOLS_MATE, id), ENDED_AT);
			if (request) await api.record(request);
		}
		expect((await api.list()).map((game) => game.client_game_id)).toEqual(['b', 'a']);
	});

	it('menolak partai yang tidak sah', async () => {
		const api = setup();
		const request = maiaGameRequest(played(FOOLS_MATE), ENDED_AT);
		if (!request) throw new Error('partai belum selesai');

		await expect(api.record({ ...request, client_game_id: '' })).rejects.toBeInstanceOf(
			MaiaGameRejectedError
		);
		await expect(api.record({ ...request, increment_ms: null })).rejects.toBeInstanceOf(
			MaiaGameRejectedError
		);
		await expect(api.record({ ...request, termination: 'stalemate' })).rejects.toBeInstanceOf(
			MaiaGameRejectedError
		);
		expect(await api.list()).toEqual([]);
	});
});
