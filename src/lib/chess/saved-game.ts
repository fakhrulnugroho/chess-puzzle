import { Chess } from 'chess.js';
import type { Color } from 'chessground/types';
import { MAIA_LEVELS } from '#lib/maia/play.ts';
import { randomUuid } from '#lib/uuid.ts';
import { createClock, findTimeControl, type ClockState, type TimeControl } from './clock.ts';

/** Kunci localStorage partai melawan Maia yang sedang berjalan. */
export const SAVED_GAME_KEY = 'skaq:maia-game';

const VERSION = 5;
/** Batas panjang id partai tersimpan. */
const MAX_ID_LENGTH = 64;
const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export type GameSettings = {
	/** Warna pemain; Maia memegang warna sebaliknya. */
	playerColor: Color;
	/** Level Maia, salah satu dari MAIA_LEVELS. */
	elo: number;
	/** Salah satu preset TIME_CONTROLS, atau `null` untuk partai tanpa batas waktu. */
	timeControl: TimeControl | null;
};

/**
 * Lama berpikir Maia yang sudah diundi untuk gilirannya sekarang, agar saat halaman dibuka lagi
 * Maia hanya menunggu sisanya, bukan mengundi ulang dari awal.
 */
export type EngineThink = {
	/** Jumlah ply saat giliran Maia ini dimulai; hanya berlaku untuk posisi itu. */
	ply: number;
	/** Awal giliran Maia (milidetik `Date.now()`). */
	startedAt: number;
	durationMs: number;
};

/** Partai melawan Maia: pengaturan, posisi, jam, dan warna yang kehabisan waktu. */
export type GameState = {
	/** Id acak partai; kunci idempoten saat partai yang selesai dicatat ke riwayat. */
	id: string;
	/** Awal partai (milidetik `Date.now()`). */
	startedAt: number;
	settings: GameSettings;
	chess: Chess;
	/** `null` bila partai tanpa batas waktu. */
	clock: ClockState | null;
	flagged: Color | null;
	/** `null` bila Maia belum mulai berpikir untuk posisi ini. */
	engineThink: EngineThink | null;
	/**
	 * Lama tiap ply dalam milidetik, sejajar dengan langkah partai: dari awal giliran sampai
	 * langkahnya dijalankan, termasuk waktu selama aplikasi ditinggal.
	 */
	moveTimesMs: number[];
	/** Awal giliran yang sedang berjalan (milidetik `Date.now()`). */
	turnStartedAt: number;
};

/** Id partai baru. */
export function newGameId(): string {
	return randomUuid(crypto);
}

/** Partai baru dari posisi awal dengan jam penuh; giliran putih dimulai pada `now`. */
export function createGame(settings: GameSettings, now = Date.now(), id = newGameId()): GameState {
	return {
		id,
		startedAt: now,
		settings,
		chess: new Chess(),
		clock: settings.timeControl ? createClock(settings.timeControl) : null,
		flagged: null,
		engineThink: null,
		moveTimesMs: [],
		turnStartedAt: now
	};
}

type SavedGame = {
	version: number;
	id: string;
	startedAt: number;
	playerColor: Color;
	elo: number;
	timeControl: TimeControl | null;
	moves: string[];
	clock: ClockState | null;
	flagged: Color | null;
	engineThink: EngineThink | null;
	moveTimesMs: number[];
	turnStartedAt: number;
};

/** Partai dalam bentuk JSON: pengaturan, jam, dan daftar langkah UCI dari posisi awal. */
export function serializeGame(game: GameState): string {
	const { settings } = game;
	const saved: SavedGame = {
		version: VERSION,
		id: game.id,
		startedAt: game.startedAt,
		playerColor: settings.playerColor,
		elo: settings.elo,
		timeControl: settings.timeControl,
		moves: game.chess.history({ verbose: true }).map((move) => move.lan),
		clock: game.clock,
		flagged: game.flagged,
		engineThink: game.engineThink,
		moveTimesMs: game.moveTimesMs,
		turnStartedAt: game.turnStartedAt
	};
	return JSON.stringify(saved);
}

/**
 * Pulihkan partai tersimpan dengan memainkan ulang semua langkahnya. Data versi 1 dibaca sebagai
 * partai tanpa batas waktu, data versi 1-2 tanpa lama berpikir Maia, data versi 1-3 tanpa
 * lama tiap ply (diisi 0, dengan giliran berjalan dimulai pada `now`), dan data versi 1-4 tanpa
 * id (dibuat dari `newId`) dan awal partai (diperkirakan dari lama tiap ply). Data rusak, versi
 * lain, atau langkah ilegal menghasilkan `null`, sehingga halaman cukup memulai partai baru. Lama
 * berpikir Maia yang tidak cocok dengan posisi hanya dibuang, partainya tetap dipulihkan.
 */
export function restoreGame(
	raw: string | null,
	now = Date.now(),
	newId: () => string = newGameId
): GameState | null {
	if (!raw) return null;
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	const saved = parseSaved(data, now, newId);
	if (!saved) return null;

	const chess = new Chess();
	for (const uci of saved.moves) {
		try {
			chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
		} catch {
			return null;
		}
	}
	// Jam yang berjalan selalu milik pihak yang sedang giliran.
	const turn: Color = chess.turn() === 'w' ? 'white' : 'black';
	if (saved.clock?.running && saved.clock.running !== turn) return null;

	const think = saved.engineThink;
	const thinkValid =
		think !== null &&
		think.ply === saved.moves.length &&
		turn !== saved.playerColor &&
		saved.flagged === null &&
		!chess.isGameOver();

	return {
		id: saved.id,
		startedAt: saved.startedAt,
		settings: {
			playerColor: saved.playerColor,
			elo: saved.elo,
			timeControl: saved.timeControl
		},
		chess,
		clock: saved.clock,
		flagged: saved.flagged,
		engineThink: thinkValid ? think : null,
		moveTimesMs: saved.moveTimesMs,
		turnStartedAt: saved.turnStartedAt
	};
}

function isColor(value: unknown): value is Color {
	return value === 'white' || value === 'black';
}

function isClockState(value: unknown): value is ClockState {
	if (typeof value !== 'object' || value === null) return false;
	const clock = value as Record<string, unknown>;
	return (
		Number.isFinite(clock.white) &&
		Number.isFinite(clock.black) &&
		Number.isFinite(clock.since) &&
		(clock.running === null || isColor(clock.running))
	);
}

function parseEngineThink(value: unknown): EngineThink | null {
	if (typeof value !== 'object' || value === null) return null;
	const think = value as Record<string, unknown>;
	const valid =
		Number.isInteger(think.ply) &&
		Number.isFinite(think.startedAt) &&
		Number.isFinite(think.durationMs) &&
		(think.durationMs as number) >= 0;
	if (!valid) return null;
	return {
		ply: think.ply as number,
		startedAt: think.startedAt as number,
		durationMs: think.durationMs as number
	};
}

/** Lama tiap ply versi 4 ke atas: harus sejajar dengan langkah dan tidak negatif. */
function parseMoveTimes(
	value: Record<string, unknown>,
	moveCount: number
): { moveTimesMs: number[]; turnStartedAt: number } | null {
	const times = value.moveTimesMs;
	const valid =
		Array.isArray(times) &&
		times.length === moveCount &&
		times.every((ms) => Number.isFinite(ms) && (ms as number) >= 0) &&
		Number.isFinite(value.turnStartedAt);
	if (!valid) return null;
	return { moveTimesMs: times as number[], turnStartedAt: value.turnStartedAt as number };
}

/** Id dan awal partai versi 5, atau `null` bila tidak sah. */
function parseIdentity(value: Record<string, unknown>): { id: string; startedAt: number } | null {
	const valid =
		typeof value.id === 'string' &&
		value.id.length > 0 &&
		value.id.length <= MAX_ID_LENGTH &&
		Number.isFinite(value.startedAt);
	if (!valid) return null;
	return { id: value.id as string, startedAt: value.startedAt as number };
}

/** Validasi data mentah dan ubah ke bentuk versi terbaru, atau `null` bila tidak valid. */
function parseSaved(data: unknown, now: number, newId: () => string): SavedGame | null {
	if (typeof data !== 'object' || data === null) return null;
	const value = data as Record<string, unknown>;
	const valid =
		isColor(value.playerColor) &&
		typeof value.elo === 'number' &&
		MAIA_LEVELS.includes(value.elo) &&
		Array.isArray(value.moves) &&
		value.moves.every((move) => typeof move === 'string' && UCI_PATTERN.test(move));
	if (!valid) return null;
	const moves = value.moves as string[];
	// Versi 1-3 belum mencatat lama tiap ply.
	let moveTimes: { moveTimesMs: number[]; turnStartedAt: number } = {
		moveTimesMs: moves.map(() => 0),
		turnStartedAt: now
	};
	if (value.version === 4 || value.version === VERSION) {
		const parsed = parseMoveTimes(value, moves.length);
		if (!parsed) return null;
		moveTimes = parsed;
	}
	// Versi 1-4 belum punya id dan awal partai: awalnya diperkirakan dari lama tiap ply.
	let identity: { id: string; startedAt: number } | null = null;
	if (value.version === VERSION) {
		identity = parseIdentity(value);
		if (!identity) return null;
	}
	const base = {
		version: VERSION,
		...(identity ?? {
			id: newId(),
			startedAt: moveTimes.turnStartedAt - moveTimes.moveTimesMs.reduce((sum, ms) => sum + ms, 0)
		}),
		playerColor: value.playerColor as Color,
		elo: value.elo as number,
		moves,
		...moveTimes
	};

	// Versi 1 belum mengenal time control.
	if (value.version === 1) {
		return { ...base, timeControl: null, clock: null, flagged: null, engineThink: null };
	}
	// Versi 2 belum menyimpan lama berpikir Maia.
	if (![2, 3, 4, VERSION].includes(value.version as number)) return null;
	const engineThink = value.version === 2 ? null : parseEngineThink(value.engineThink);

	if (value.timeControl === null) {
		if (value.clock !== null || value.flagged !== null) return null;
		return { ...base, timeControl: null, clock: null, flagged: null, engineThink };
	}
	// Preset dicocokkan ulang agar time control buatan sendiri ditolak.
	const timeControl = findTimeControl(value.timeControl);
	if (!timeControl || !isClockState(value.clock)) return null;
	if (value.flagged !== null && !isColor(value.flagged)) return null;
	// Jam sudah dibekukan saat waktu habis.
	if (value.flagged !== null && value.clock.running !== null) return null;
	return { ...base, timeControl, clock: value.clock, flagged: value.flagged, engineThink };
}
