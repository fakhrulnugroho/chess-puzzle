import { describe, expect, it } from 'vitest';
import { PuzzleAttempt, invalidPuzzleResult, skippedResult } from './puzzle-attempt.ts';

describe('PuzzleAttempt', () => {
	it('terpecahkan tanpa salah adalah percobaan pertama', () => {
		const attempt = new PuzzleAttempt(1_000);
		expect(attempt.result).toBeNull();
		expect(attempt.finish('solved', 6_000)).toEqual({
			status: 'solved',
			first_try: true,
			wrong_moves: 0,
			duration_ms: 5_000
		});
	});

	it('salah lalu benar bukan percobaan pertama', () => {
		const attempt = new PuzzleAttempt(0);
		attempt.recordWrong();
		attempt.recordWrong();
		expect(attempt.finish('solved', 3_000)).toMatchObject({
			status: 'solved',
			first_try: false,
			wrong_moves: 2
		});
	});

	it('"Ulangi" lalu benar bukan percobaan pertama', () => {
		const attempt = new PuzzleAttempt(0);
		attempt.recordRetry();
		expect(attempt.finish('solved', 1_000)).toMatchObject({ first_try: false, wrong_moves: 0 });
	});

	it('menghitung langkah salah sebelum dan sesudah "Ulangi"', () => {
		const attempt = new PuzzleAttempt(0);
		attempt.recordWrong();
		attempt.recordRetry();
		attempt.recordWrong();
		expect(attempt.finish('solved', 1_000).wrong_moves).toBe(2);
	});

	it('tidak menghitung waktu selama dijeda', () => {
		const attempt = new PuzzleAttempt(0);
		attempt.pause(2_000);
		attempt.resume(10_000);
		attempt.pause(11_000);
		attempt.resume(20_000);
		expect(attempt.finish('solved', 23_000).duration_ms).toBe(6_000);
	});

	it('jeda atau lanjut berulang tidak menghitung ganda', () => {
		const attempt = new PuzzleAttempt(0);
		attempt.resume(500);
		attempt.pause(2_000);
		attempt.pause(5_000);
		attempt.resume(8_000);
		attempt.resume(9_000);
		expect(attempt.finish('solved', 10_000).duration_ms).toBe(4_000);
	});

	it('mulai dalam keadaan tersembunyi baru berjalan saat dilanjutkan', () => {
		const attempt = new PuzzleAttempt(0, true);
		attempt.resume(5_000);
		expect(attempt.finish('solved', 7_000).duration_ms).toBe(2_000);
	});

	it('selesai saat dijeda memakai waktu sampai jeda', () => {
		const attempt = new PuzzleAttempt(0);
		attempt.pause(3_000);
		expect(attempt.finish('skipped', 9_000).duration_ms).toBe(3_000);
	});

	it('dilewati tidak pernah percobaan pertama', () => {
		const attempt = new PuzzleAttempt(0);
		expect(attempt.finish('skipped', 4_000)).toEqual({
			status: 'skipped',
			first_try: false,
			wrong_moves: 0,
			duration_ms: 4_000
		});
	});

	it('hasil beku sesudah selesai', () => {
		const attempt = new PuzzleAttempt(0);
		const result = attempt.finish('solved', 1_000);
		attempt.recordWrong();
		attempt.recordRetry();
		attempt.resume(2_000);
		expect(attempt.finish('skipped', 9_000)).toBe(result);
		expect(attempt.result).toEqual({
			status: 'solved',
			first_try: true,
			wrong_moves: 0,
			duration_ms: 1_000
		});
	});
});

describe('invalidPuzzleResult', () => {
	it('dilewati dengan durasi 0', () => {
		expect(invalidPuzzleResult()).toEqual({
			status: 'skipped',
			first_try: false,
			wrong_moves: 0,
			duration_ms: 0
		});
	});
});

describe('skippedResult', () => {
	it('AC-4: puzzle rusak di tengah permainan melaporkan wrong_moves dan duration_ms yang tercatat', () => {
		const attempt = new PuzzleAttempt(0);
		attempt.recordWrong();
		attempt.recordWrong();
		expect(skippedResult(attempt, 5_000)).toEqual({
			status: 'skipped',
			first_try: false,
			wrong_moves: 2,
			duration_ms: 5_000
		});
	});

	it('AC-4: tanpa percobaan mengembalikan invalidPuzzleResult()', () => {
		expect(skippedResult(null, 5_000)).toEqual(invalidPuzzleResult());
	});
});
