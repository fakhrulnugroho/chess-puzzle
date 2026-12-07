import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
	TIME_CONTROLS,
	createClock,
	findTimeControl,
	flaggedColor,
	formatClock,
	pressClock,
	remainingMs,
	stopClock,
	timeControlLabel,
	timeoutWinner
} from './clock.ts';

const TC = { initialMs: 180_000, incrementMs: 2_000 };

describe('time control', () => {
	it('memberi label preset', () => {
		expect(TIME_CONTROLS.map(timeControlLabel)).toEqual([
			'3+2',
			'5+0',
			'5+3',
			'10+0',
			'10+5',
			'15+10',
			'30+0'
		]);
		expect(timeControlLabel(null)).toBe('Tanpa waktu');
	});

	it('hanya mengenali preset', () => {
		expect(findTimeControl({ initialMs: 300_000, incrementMs: 3_000 })).toBe(TIME_CONTROLS[2]);
		expect(findTimeControl({ initialMs: 300_000, incrementMs: 1_000 })).toBeUndefined();
		expect(findTimeControl(null)).toBeUndefined();
		expect(findTimeControl('5+3')).toBeUndefined();
	});
});

describe('jam', () => {
	it('belum berjalan sebelum langkah pertama putih', () => {
		const clock = createClock(TC);
		expect(remainingMs(clock, 'white', 50_000)).toBe(180_000);
		expect(flaggedColor(clock, 10_000_000)).toBeNull();
	});

	it('langkah pertama putih gratis, lalu jam hitam berjalan', () => {
		const clock = pressClock(createClock(TC), 'white', TC, 1_000);
		expect(clock).toEqual({ white: 180_000, black: 180_000, running: 'black', since: 1_000 });
		expect(remainingMs(clock, 'black', 6_000)).toBe(175_000);
		expect(remainingMs(clock, 'white', 6_000)).toBe(180_000);
	});

	it('memotong waktu pihak yang melangkah dan menambah increment', () => {
		let clock = pressClock(createClock(TC), 'white', TC, 0);
		clock = pressClock(clock, 'black', TC, 10_000);
		expect(clock.black).toBe(172_000);
		expect(clock.running).toBe('white');
		clock = pressClock(clock, 'white', TC, 13_000);
		expect(clock.white).toBe(179_000);
		expect(clock.running).toBe('black');
	});

	it('menghitung waktu selama aplikasi ditinggal', () => {
		const clock = pressClock(createClock(TC), 'white', TC, 0);
		expect(remainingMs(clock, 'black', 60 * 60_000)).toBe(0);
		expect(flaggedColor(clock, 60 * 60_000)).toBe('black');
	});

	it('waktu habis tepat di batas 0 ms', () => {
		const clock = pressClock(createClock(TC), 'white', TC, 0);
		expect(flaggedColor(clock, 179_999)).toBeNull();
		expect(flaggedColor(clock, 180_000)).toBe('black');
	});

	it('tidak menambah waktu bila jam lokal mundur', () => {
		const clock = pressClock(createClock(TC), 'white', TC, 5_000);
		expect(remainingMs(clock, 'black', 1_000)).toBe(180_000);
	});

	it('stopClock membekukan sisa waktu', () => {
		const running = pressClock(createClock(TC), 'white', TC, 0);
		const stopped = stopClock(running, 30_000);
		expect(stopped.running).toBeNull();
		expect(stopped.black).toBe(150_000);
		expect(remainingMs(stopped, 'black', 999_999)).toBe(150_000);
		expect(stopClock(stopped, 50_000)).toBe(stopped);
	});
});

describe('timeoutWinner', () => {
	it('lawan menang bila masih punya bidak selain raja', () => {
		const chess = new Chess('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1');
		expect(timeoutWinner(chess, 'black')).toBe('white');
	});

	it('remis bila lawan tinggal raja sendirian', () => {
		const chess = new Chess('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
		expect(timeoutWinner(chess, 'white')).toBeNull();
	});

	it('lawan dengan satu bidak ringan tetap menang', () => {
		const chess = new Chess('4k3/8/8/8/8/8/4R3/4K1n1 w - - 0 1');
		expect(timeoutWinner(chess, 'white')).toBe('black');
	});
});

describe('formatClock', () => {
	it.each([
		[180_000, '3:00'],
		[61_001, '1:02'],
		[10_000, '0:10'],
		[9_999, '0:10.0'],
		[9_401, '0:09.5'],
		[50, '0:00.1'],
		[0, '0:00.0'],
		[-500, '0:00.0'],
		[1_800_000, '30:00']
	])('%i ms → %s', (ms, text) => {
		expect(formatClock(ms)).toBe(text);
	});
});
