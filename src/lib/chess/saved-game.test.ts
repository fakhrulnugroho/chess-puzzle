import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { TIME_CONTROLS, createClock, pressClock } from './clock.ts';
import { createGame, restoreGame, serializeGame, type GameSettings } from './saved-game.ts';

const SETTINGS: GameSettings = { playerColor: 'black', elo: 1500, timeControl: null };
const BLITZ = TIME_CONTROLS[2];

function untimed(chess: Chess) {
	return {
		id: 'partai-1',
		startedAt: 40_000,
		settings: SETTINGS,
		chess,
		clock: null,
		flagged: null,
		engineThink: null,
		moveTimesMs: chess.history().map(() => 1_000),
		turnStartedAt: 50_000
	};
}

/** Data tersimpan versi terbaru; lama tiap ply diisi 0 sejajar dengan `moves` bila tidak diberikan. */
function saved(overrides: Record<string, unknown>): string {
	const moves = (overrides.moves as string[] | undefined) ?? [];
	return JSON.stringify({
		version: 5,
		id: 'partai-1',
		startedAt: 40_000,
		playerColor: 'black',
		elo: 1500,
		timeControl: null,
		moves,
		clock: null,
		flagged: null,
		engineThink: null,
		moveTimesMs: moves.map(() => 0),
		turnStartedAt: 50_000,
		...overrides
	});
}

describe('serializeGame dan restoreGame', () => {
	it('memulihkan pengaturan dan posisi partai', () => {
		const chess = new Chess();
		for (const san of ['e4', 'e5', 'Nf3', 'Nc6']) chess.move(san);

		const restored = restoreGame(serializeGame(untimed(chess)));

		expect(restored?.settings).toEqual(SETTINGS);
		expect(restored?.chess.fen()).toBe(chess.fen());
		expect(restored?.chess.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
		expect(restored?.clock).toBeNull();
		expect(restored?.flagged).toBeNull();
	});

	it('menyimpan promosi lengkap dengan bidaknya', () => {
		const chess = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');
		chess.move({ from: 'a7', to: 'a8', promotion: 'n' });
		const json = serializeGame(untimed(chess));
		expect((JSON.parse(json) as { moves: string[] }).moves).toEqual(['a7a8n']);
	});

	it('memulihkan partai tanpa langkah', () => {
		const restored = restoreGame(saved({}));
		expect(restored?.chess.history()).toEqual([]);
	});

	it('memulihkan time control dan jam yang sedang berjalan', () => {
		const chess = new Chess();
		chess.move('e4');
		const clock = pressClock(createClock(BLITZ), 'white', BLITZ, 1_000);
		const settings = { ...SETTINGS, timeControl: BLITZ };

		const restored = restoreGame(serializeGame({ ...untimed(chess), settings, clock }));

		expect(restored?.settings.timeControl).toBe(BLITZ);
		expect(restored?.clock).toEqual(clock);
		expect(restored?.flagged).toBeNull();
	});

	it('memulihkan partai yang selesai karena waktu habis', () => {
		const clock = { white: 0, black: 300_000, running: null, since: 5_000 };
		const restored = restoreGame(
			saved({ timeControl: BLITZ, moves: ['e2e4'], clock, flagged: 'white' })
		);
		expect(restored?.flagged).toBe('white');
		expect(restored?.clock).toEqual(clock);
	});

	it('memulihkan lama berpikir Maia pada gilirannya', () => {
		// Pemain hitam; sesudah e4 e5 giliran putih, yaitu Maia.
		const chess = new Chess();
		chess.move('e4');
		chess.move('e5');
		const engineThink = { ply: 2, startedAt: 10_000, durationMs: 4_200 };

		const restored = restoreGame(serializeGame({ ...untimed(chess), engineThink }));

		expect(restored?.engineThink).toEqual(engineThink);
	});

	it('memulihkan lama tiap ply dan awal giliran yang berjalan', () => {
		const chess = new Chess();
		chess.move('e4');
		chess.move('e5');
		const game = { ...untimed(chess), moveTimesMs: [0, 3_250], turnStartedAt: 42_000 };

		const restored = restoreGame(serializeGame(game));

		expect(restored?.moveTimesMs).toEqual([0, 3_250]);
		expect(restored?.turnStartedAt).toBe(42_000);
	});

	it('menyimpan id dan awal partai', () => {
		const chess = new Chess();
		chess.move('e4');
		const restored = restoreGame(serializeGame(untimed(chess)));
		expect(restored?.id).toBe('partai-1');
		expect(restored?.startedAt).toBe(40_000);
	});

	it('membaca data versi 4 dengan id baru dan awal partai dari lama tiap ply', () => {
		const raw = saved({
			version: 4,
			id: undefined,
			startedAt: undefined,
			moves: ['e2e4', 'e7e5'],
			moveTimesMs: [2_000, 3_000],
			turnStartedAt: 50_000
		});

		const restored = restoreGame(raw, 99_000, () => 'id-baru');

		expect(restored?.id).toBe('id-baru');
		expect(restored?.startedAt).toBe(45_000);
		expect(restored?.moveTimesMs).toEqual([2_000, 3_000]);
	});

	it('membaca data versi 3 dengan lama ply 0 dan giliran mulai saat dipulihkan', () => {
		const think = { ply: 2, startedAt: 10_000, durationMs: 4_200 };
		const raw = JSON.stringify({
			version: 3,
			playerColor: 'black',
			elo: 1500,
			timeControl: null,
			moves: ['e2e4', 'e7e5'],
			clock: null,
			flagged: null,
			engineThink: think
		});

		const restored = restoreGame(raw, 99_000);

		expect(restored?.moveTimesMs).toEqual([0, 0]);
		expect(restored?.turnStartedAt).toBe(99_000);
		expect(restored?.engineThink).toEqual(think);
	});

	it('membaca data versi 2 tanpa lama berpikir Maia', () => {
		const restored = restoreGame(saved({ version: 2, moves: ['e2e4', 'e7e5'] }));
		expect(restored?.chess.history()).toEqual(['e4', 'e5']);
		expect(restored?.engineThink).toBeNull();
	});

	it.each([
		['ply tidak cocok', { ply: 1, startedAt: 10_000, durationMs: 4_200 }, ['e2e4', 'e7e5']],
		['bukan giliran Maia', { ply: 1, startedAt: 10_000, durationMs: 4_200 }, ['e2e4']],
		['durasi negatif', { ply: 2, startedAt: 10_000, durationMs: -1 }, ['e2e4', 'e7e5']],
		['bentuk rusak', { ply: '2' }, ['e2e4', 'e7e5']]
	])(
		'membuang lama berpikir Maia yang tidak valid (%s) tanpa menolak partai',
		(_, think, moves) => {
			const restored = restoreGame(saved({ moves, engineThink: think }));
			expect(restored?.chess.history()).toHaveLength(moves.length);
			expect(restored?.engineThink).toBeNull();
		}
	);

	it('membaca data versi 1 sebagai partai tanpa waktu', () => {
		const raw = JSON.stringify({
			version: 1,
			playerColor: 'white',
			elo: 1200,
			moves: ['e2e4', 'e7e5']
		});
		const restored = restoreGame(raw);
		expect(restored?.settings).toEqual({ playerColor: 'white', elo: 1200, timeControl: null });
		expect(restored?.moveTimesMs).toEqual([0, 0]);
		expect(restored?.chess.history()).toEqual(['e4', 'e5']);
		expect(restored?.clock).toBeNull();
	});
});

const RUNNING_CLOCK = { white: 300_000, black: 300_000, running: 'black', since: 1_000 };

describe('restoreGame menolak data tidak valid', () => {
	it.each([
		['kosong', null],
		['string kosong', ''],
		['JSON rusak', '{"version":'],
		['bukan objek', '42'],
		['versi lain', saved({ version: 99 })],
		['versi 5 tanpa id', saved({ id: undefined })],
		['id kosong', saved({ id: '' })],
		['awal partai bukan angka', saved({ startedAt: 'kemarin' })],
		['warna tidak dikenal', saved({ playerColor: 'red' })],
		['level di luar daftar', saved({ elo: 1550 })],
		['langkah bukan UCI', saved({ moves: ['e4'] })],
		['langkah ilegal di tengah', saved({ moves: ['e2e4', 'e7e5', 'e1e3'] })],
		['lama ply tidak sejajar dengan langkah', saved({ moves: ['e2e4'], moveTimesMs: [] })],
		['lama ply negatif', saved({ moves: ['e2e4'], moveTimesMs: [-1] })],
		['lama ply tidak ada', saved({ moves: ['e2e4'], moveTimesMs: undefined })],
		['awal giliran bukan angka', saved({ turnStartedAt: 'kemarin' })],
		[
			'time control buatan sendiri',
			saved({
				timeControl: { initialMs: 240_000, incrementMs: 0 },
				moves: ['e2e4'],
				clock: RUNNING_CLOCK
			})
		],
		['time control tanpa jam', saved({ timeControl: BLITZ, clock: null })],
		['jam tanpa time control', saved({ clock: RUNNING_CLOCK, moves: ['e2e4'] })],
		[
			'jam berjalan untuk pihak yang bukan giliran',
			saved({ timeControl: BLITZ, moves: ['e2e4', 'e7e5'], clock: RUNNING_CLOCK })
		],
		[
			'waktu habis tapi jam masih berjalan',
			saved({ timeControl: BLITZ, moves: ['e2e4'], clock: RUNNING_CLOCK, flagged: 'black' })
		],
		[
			'sisa waktu bukan angka',
			saved({ timeControl: BLITZ, moves: ['e2e4'], clock: { ...RUNNING_CLOCK, white: '5:00' } })
		]
	])('%s', (_, raw) => {
		expect(restoreGame(raw)).toBeNull();
	});
});

describe('createGame', () => {
	it('membuat partai kosong dengan jam penuh dan giliran putih dimulai pada now', () => {
		const game = createGame({ ...SETTINGS, timeControl: BLITZ }, 7_000, 'id-x');
		expect(game.id).toBe('id-x');
		expect(game.startedAt).toBe(7_000);
		expect(game.chess.history()).toEqual([]);
		expect(game.clock).toEqual(createClock(BLITZ));
		expect(game.moveTimesMs).toEqual([]);
		expect(game.turnStartedAt).toBe(7_000);
	});

	it('membuat id acak yang berbeda tiap partai', () => {
		expect(createGame(SETTINGS).id).not.toBe(createGame(SETTINGS).id);
	});

	it('tanpa jam untuk partai tanpa batas waktu', () => {
		expect(createGame(SETTINGS).clock).toBeNull();
	});
});
