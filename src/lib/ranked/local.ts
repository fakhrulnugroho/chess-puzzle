// Ranked di perangkat: tahap dan game-nya di IndexedDB (`ranked_challenges`). Aturannya mengikuti
// Maia challenge di api (satu tahap aktif, satu game berjalan, game dicatat sebelum langkah
// pertama, finish idempoten, tahap lolos saat target tercapai), tetapi game langsung dinilai saat
// selesai dengan aturan tetap, tanpa menunggu analisis (analisis Stockfish datang belakangan dan
// hanya untuk review). Setiap perubahan satu transaksi readwrite,
// jadi aman walau aplikasi terbuka di dua tab.

import type { Color } from 'chessground/types';
import {
	finishProblem,
	type CreateRankedChallengeRequest,
	type FinishRankedGameRequest,
	type GameAnalysis,
	type RankedChallenge,
	type RankedGame,
	type RankedGameResponse
} from '#lib/api/ranked.ts';
import { findTimeControl } from '#lib/chess/clock.ts';
import { MODEL_COMMIT } from '#lib/maia/config.ts';
import type { NewRankedChallenge, PuzzleDatabase, StoredRankedChallenge } from '#lib/storage/db.ts';
import { rankedGamePgn } from './pgn.ts';
import {
	COLOR_HISTORY,
	currentRating,
	maiaEloFor,
	pickColor,
	rateGame,
	RATING_RULE
} from './rating.ts';
import { stageInfo, stageStatuses } from './stages.ts';

/** Galat Ranked; pesannya untuk ditampilkan ke pengguna. */
export class RankedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'RankedError';
	}
}

export class RankedNotFoundError extends RankedError {
	constructor(message: string) {
		super(message);
		this.name = 'RankedNotFoundError';
	}
}

/** Masih ada tahap yang berjalan; hanya boleh satu. */
export class ChallengeActiveError extends RankedError {
	readonly activeId: number;

	constructor(activeId: number) {
		super('Masih ada tahap Ranked yang berjalan.');
		this.activeId = activeId;
		this.name = 'ChallengeActiveError';
	}
}

/** Tahap belum terbuka karena tahap sebelumnya belum lolos. */
export class StageLockedError extends RankedError {
	constructor() {
		super('Tahap ini belum terbuka. Loloskan tahap sebelumnya dulu.');
		this.name = 'StageLockedError';
	}
}

/** Tahap sudah pernah lolos dan tidak dimainkan lagi. */
export class StagePassedError extends RankedError {
	constructor() {
		super('Tahap ini sudah lolos.');
		this.name = 'StagePassedError';
	}
}

/** Tahap sudah lolos atau diakhiri, jadi game-nya tidak bisa dimulai atau diubah. */
export class ChallengeNotActiveError extends RankedError {
	constructor() {
		super('Tahap ini sudah berakhir.');
		this.name = 'ChallengeNotActiveError';
	}
}

/** Masih ada game berjalan di tahap ini. */
export class GameInProgressError extends RankedError {
	readonly gameNumber: number;

	constructor(gameNumber: number) {
		super(`Game #${gameNumber} masih berjalan.`);
		this.gameNumber = gameNumber;
		this.name = 'GameInProgressError';
	}
}

/** Game sudah tercatat dengan hasil lain. */
export class GameConflictError extends RankedError {
	constructor() {
		super('Game ini sudah tercatat dengan hasil lain.');
		this.name = 'GameConflictError';
	}
}

/** Permintaan tidak sah, mis. jam bukan preset atau hasil tidak cocok dengan cara berakhir. */
export class InvalidRankedRequestError extends RankedError {
	constructor(message: string) {
		super(message);
		this.name = 'InvalidRankedRequestError';
	}
}

export interface LocalRankedApiOptions {
	db: () => Promise<PuzzleDatabase>;
	now?: () => Date;
	/** Bilangan bulat acak di [0, n) untuk `pickColor`; diganti di test. */
	intN?: (n: number) => number;
}

/** Batalkan transaksi lalu lempar `error`. */
async function fail(tx: { abort(): void; done: Promise<void> }, error: Error): Promise<never> {
	tx.abort();
	await tx.done.catch(() => {});
	throw error;
}

/** Warna pemain di game-game terakhir semua tahap, yang terbaru dulu. */
function recentColors(challenges: readonly StoredRankedChallenge[]): Color[] {
	return [...challenges]
		.sort((a, b) => b.id - a.id)
		.flatMap((challenge) => [...challenge.games].reverse().map((game) => game.player_color))
		.slice(0, COLOR_HISTORY);
}

/** Hasil finish yang sama dengan yang sudah tercatat: aman diulang. */
function sameOutcome(game: RankedGame, request: FinishRankedGameRequest): boolean {
	return game.result === request.result && game.termination === request.termination;
}

export function createLocalRankedApi(options: LocalRankedApiOptions) {
	const now = () => (options.now?.() ?? new Date()).toISOString();
	const intN = options.intN ?? ((n: number) => Math.floor(Math.random() * n));

	/** Nilai game berjalan dengan `request`, lalu loloskan tahap bila target tercapai. */
	function rate(
		challenge: StoredRankedChallenge,
		game: RankedGame,
		request: FinishRankedGameRequest,
		at: string
	): { challenge: StoredRankedChallenge; game: RankedGame } {
		const delta = rateGame(request.result, game.rating_before, challenge.start_rating);
		const rated: RankedGame = {
			...game,
			status: 'rated',
			result: request.result,
			termination: request.termination,
			moves: [...request.moves],
			move_times_ms: [...request.move_times_ms],
			rating_delta: delta,
			rating_after: game.rating_before + delta,
			rating_rule: RATING_RULE,
			ended_at: at
		};
		rated.pgn = rankedGamePgn(challenge, rated);
		const games = challenge.games.map((item) =>
			item.game_number === game.game_number ? rated : item
		);
		const completed = (rated.rating_after ?? 0) >= challenge.target_rating;
		return {
			game: rated,
			challenge: {
				...challenge,
				games,
				status: completed ? 'completed' : challenge.status,
				ended_at: completed ? at : challenge.ended_at
			}
		};
	}

	async function readAll(): Promise<StoredRankedChallenge[]> {
		const db = await options.db();
		return db.getAll('ranked_challenges');
	}

	return {
		/** Semua tahap yang pernah dimulai, yang terbaru dulu. */
		list: async (): Promise<RankedChallenge[]> => (await readAll()).sort((a, b) => b.id - a.id),

		/** Tahap yang sedang berjalan, atau `null`. */
		getActive: async (): Promise<RankedChallenge | null> => {
			const db = await options.db();
			return (await db.getFromIndex('ranked_challenges', 'status', 'active')) ?? null;
		},

		get: async (id: number): Promise<RankedChallenge> => {
			const db = await options.db();
			const challenge = await db.get('ranked_challenges', id);
			if (!challenge) throw new RankedNotFoundError('Tahap Ranked ini tidak ada.');
			return challenge;
		},

		/**
		 * Mulai tahap. Ditolak bila jamnya bukan preset, masih ada tahap berjalan
		 * (`ChallengeActiveError`), tahapnya belum terbuka (`StageLockedError`), atau sudah lolos
		 * (`StagePassedError`).
		 */
		create: async (request: CreateRankedChallengeRequest): Promise<RankedChallenge> => {
			const info = stageInfo(request.stage);
			if (!info) throw new InvalidRankedRequestError('Tahap Ranked tidak dikenal.');
			const clock = findTimeControl({
				initialMs: request.initial_ms,
				incrementMs: request.increment_ms
			});
			if (!clock) throw new InvalidRankedRequestError('Pilih salah satu waktu yang tersedia.');

			const db = await options.db();
			const tx = db.transaction('ranked_challenges', 'readwrite');
			const all = await tx.store.getAll();
			const active = all.find((challenge) => challenge.status === 'active');
			if (active) return fail(tx, new ChallengeActiveError(active.id));
			const state = stageStatuses(all).find((status) => status.stage === info.stage)?.state;
			if (state === 'passed') return fail(tx, new StagePassedError());
			if (state !== 'available') return fail(tx, new StageLockedError());

			const fresh: NewRankedChallenge = {
				stage: info.stage,
				start_rating: info.start,
				target_rating: info.target,
				initial_ms: clock.initialMs,
				increment_ms: clock.incrementMs,
				model_version: MODEL_COMMIT,
				status: 'active',
				created_at: now(),
				ended_at: null,
				games: []
			};
			// `id` diisi autoIncrement; tipe store menuntutnya, jadi dikosongkan lewat cast.
			const id = await tx.store.add(fresh as StoredRankedChallenge);
			await tx.done;
			return { ...fresh, id };
		},

		/**
		 * Catat game berikutnya sebagai berjalan, sebelum langkah pertama: partai yang hilang dari
		 * perangkat tetap dihitung kalah. Rating awalnya rating sekarang, level Maia terdekat dengan
		 * rating itu, dan warnanya dari `pickColor`.
		 */
		startGame: async (challengeId: number): Promise<RankedGameResponse> => {
			const db = await options.db();
			const tx = db.transaction('ranked_challenges', 'readwrite');
			const all = await tx.store.getAll();
			const challenge = all.find((item) => item.id === challengeId);
			if (!challenge) return fail(tx, new RankedNotFoundError('Tahap Ranked ini tidak ada.'));
			if (challenge.status !== 'active') return fail(tx, new ChallengeNotActiveError());
			const running = challenge.games.find((game) => game.status === 'in_progress');
			if (running) return fail(tx, new GameInProgressError(running.game_number));

			const rating = currentRating(challenge);
			const game: RankedGame = {
				game_number: challenge.games.length + 1,
				player_color: pickColor(recentColors(all), intN),
				maia_elo: maiaEloFor(rating),
				rating_before: rating,
				rating_delta: null,
				rating_after: null,
				rating_rule: null,
				status: 'in_progress',
				result: null,
				termination: null,
				moves: [],
				move_times_ms: [],
				started_at: now(),
				ended_at: null
			};
			const next = { ...challenge, games: [...challenge.games, game] };
			await tx.store.put(next);
			await tx.done;
			return { game, challenge: next };
		},

		/**
		 * Catat hasil game berjalan dan langsung nilai. Mengulang finish dengan hasil yang sama tidak
		 * mengubah apa pun; hasil berbeda ditolak (`GameConflictError`).
		 */
		finishGame: async (
			challengeId: number,
			gameNumber: number,
			request: FinishRankedGameRequest
		): Promise<RankedGameResponse> => {
			const problem = finishProblem(request);
			if (problem) throw new InvalidRankedRequestError(problem);

			const db = await options.db();
			const tx = db.transaction('ranked_challenges', 'readwrite');
			const challenge = await tx.store.get(challengeId);
			if (!challenge) return fail(tx, new RankedNotFoundError('Tahap Ranked ini tidak ada.'));
			const game = challenge.games.find((item) => item.game_number === gameNumber);
			if (!game) return fail(tx, new RankedNotFoundError(`Game #${gameNumber} tidak ada.`));
			if (game.status === 'rated') {
				if (!sameOutcome(game, request)) return fail(tx, new GameConflictError());
				await tx.done;
				return { game, challenge };
			}
			if (challenge.status !== 'active') return fail(tx, new ChallengeNotActiveError());

			const rated = rate(challenge, game, request, now());
			await tx.store.put(rated.challenge);
			await tx.done;
			return rated;
		},

		/**
		 * Simpan analisis Stockfish sebuah game yang sudah dinilai. Tidak memengaruhi rating, dan
		 * boleh untuk tahap yang sudah berakhir. Analisis yang sudah ada tidak ditimpa: game
		 * dikembalikan apa adanya, jadi aman diulang.
		 */
		saveAnalysis: async (
			challengeId: number,
			gameNumber: number,
			analysis: GameAnalysis
		): Promise<RankedGameResponse> => {
			const db = await options.db();
			const tx = db.transaction('ranked_challenges', 'readwrite');
			const challenge = await tx.store.get(challengeId);
			if (!challenge) return fail(tx, new RankedNotFoundError('Tahap Ranked ini tidak ada.'));
			const game = challenge.games.find((item) => item.game_number === gameNumber);
			if (!game) return fail(tx, new RankedNotFoundError(`Game #${gameNumber} tidak ada.`));
			if (game.status !== 'rated') {
				return fail(tx, new InvalidRankedRequestError('Game ini belum selesai.'));
			}
			if (game.analysis) {
				await tx.done;
				return { game, challenge };
			}
			const positions = game.moves.length + 1;
			if (analysis.evals.length !== positions || analysis.best.length !== positions) {
				return fail(tx, new InvalidRankedRequestError('Analisis tidak cocok dengan langkah game.'));
			}
			const analyzed: RankedGame = { ...game, analysis };
			const next: StoredRankedChallenge = {
				...challenge,
				games: challenge.games.map((item) => (item.game_number === gameNumber ? analyzed : item))
			};
			await tx.store.put(next);
			await tx.done;
			return { game: analyzed, challenge: next };
		},

		/**
		 * Akhiri tahap sebelum target. Game yang masih berjalan dihitung kalah (`abandoned`). Tahap
		 * yang sama bisa dimulai lagi dari rating awalnya.
		 */
		abandon: async (challengeId: number): Promise<RankedChallenge> => {
			const db = await options.db();
			const tx = db.transaction('ranked_challenges', 'readwrite');
			let challenge = await tx.store.get(challengeId);
			if (!challenge) return fail(tx, new RankedNotFoundError('Tahap Ranked ini tidak ada.'));
			if (challenge.status !== 'active') return fail(tx, new ChallengeNotActiveError());

			const at = now();
			const running = challenge.games.find((game) => game.status === 'in_progress');
			if (running) {
				challenge = rate(
					challenge,
					running,
					{ result: 'loss', termination: 'abandoned', moves: [], move_times_ms: [] },
					at
				).challenge;
			}
			// Kekalahan tidak pernah meloloskan tahap, jadi tahapnya pasti masih aktif di sini.
			const ended: StoredRankedChallenge = { ...challenge, status: 'abandoned', ended_at: at };
			await tx.store.put(ended);
			await tx.done;
			return ended;
		}
	};
}

export type LocalRankedApi = ReturnType<typeof createLocalRankedApi>;
