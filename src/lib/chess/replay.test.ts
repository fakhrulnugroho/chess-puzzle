import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { TIME_CONTROLS } from './clock.ts';
import { buildPgn, type PgnInput } from './pgn.ts';
import { clampPly, parseReplay, plyLabel } from './replay.ts';

const FOOLS_MATE = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];

function pgn(overrides: Partial<PgnInput> = {}): string {
	const value = buildPgn({
		event: 'Skaq+ Lawan Maia',
		playerColor: 'white',
		playerElo: null,
		maiaElo: 1500,
		timeControl: TIME_CONTROLS[0],
		result: 'loss',
		termination: 'checkmate',
		moves: FOOLS_MATE,
		moveTimesMs: [0, 4000, 3000, 2000],
		startedAt: '2026-12-08T13:05:09.000Z',
		...overrides
	});
	if (value === null) throw new Error('PGN tidak terbentuk');
	return value;
}

describe('parseReplay', () => {
	it('posisi tiap ply dari PGN berjam', () => {
		const replay = parseReplay(pgn());
		if (!replay) throw new Error('PGN tidak terbaca');

		expect(replay.sans).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
		expect(replay.plies).toHaveLength(5);
		expect(replay.plies[0].position).toMatchObject({
			fen: new Chess().fen(),
			turnColor: 'white',
			check: false,
			lastMove: undefined
		});
		const end = replay.plies[4].position;
		expect(end.fen).toBe('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
		expect(end).toMatchObject({ turnColor: 'white', check: true, lastMove: ['d8', 'h4'] });
	});

	it('papan hanya untuk dilihat: tanpa langkah legal', () => {
		const replay = parseReplay(pgn());
		expect(replay?.plies.every((ply) => ply.position.dests.size === 0)).toBe(true);
	});

	it('bidak yang dimakan dihitung sampai posisi itu', () => {
		const replay = parseReplay(pgn({ moves: ['e2e4', 'd7d5', 'e4d5'], moveTimesMs: [0, 0, 0] }));
		expect(replay?.plies[2].material.captured.white).toEqual([]);
		expect(replay?.plies[3].material.captured.white).toEqual(['p']);
		expect(replay?.plies[3].material.advantage.white).toBe(1);
	});

	it('promosi', () => {
		const moves = ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'b8c6', 'b7a8q'];
		const replay = parseReplay(pgn({ moves, moveTimesMs: moves.map(() => 0) }));
		expect(replay?.sans.at(-1)).toBe('bxa8=Q');
		expect(replay?.plies.at(-1)?.position.lastMove).toEqual(['b7', 'a8']);
	});

	it('partai tanpa langkah hanya punya posisi awal', () => {
		const replay = parseReplay(pgn({ moves: [], moveTimesMs: [], result: null }));
		expect(replay?.sans).toEqual([]);
		expect(replay?.plies).toHaveLength(1);
		expect(replay?.plies[0].position.fen).toBe(new Chess().fen());
	});

	it('mulai dari tag FEN bila ada', () => {
		const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
		const replay = parseReplay(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. e4 *`);
		expect(replay?.plies[0].position.fen).toBe(fen);
		expect(replay?.plies[1].position.lastMove).toEqual(['e2', 'e4']);
	});

	it('PGN rusak → null', () => {
		expect(parseReplay('1. e4 e5 2. Qh6 *')).toBeNull();
		expect(parseReplay('bukan pgn')).toBeNull();
	});
});

describe('clampPly', () => {
	it.each([
		[-1, 4, 0],
		[0, 4, 0],
		[2, 4, 2],
		[5, 4, 4],
		[3, 0, 0]
	])('%i dengan %i langkah → %i', (ply, last, expected) => {
		expect(clampPly(ply, last)).toBe(expected);
	});
});

describe('plyLabel', () => {
	it('nomor langkah dengan titik untuk putih dan elipsis untuk hitam', () => {
		expect(plyLabel(1, 'e4')).toBe('1. e4');
		expect(plyLabel(2, 'e5')).toBe('1… e5');
		expect(plyLabel(23, 'Nf3')).toBe('12. Nf3');
	});

	it('posisi awal tanpa label', () => {
		expect(plyLabel(0, undefined)).toBeNull();
	});
});
