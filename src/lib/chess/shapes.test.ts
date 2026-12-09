import { describe, expect, it } from 'vitest';
import { bestMoveShapes, judgmentShapes } from './shapes.ts';

describe('bestMoveShapes', () => {
	it('panah hijau untuk langkah UCI yang sah bentuknya', () => {
		expect(bestMoveShapes('e7e8q')).toEqual([{ orig: 'e7', dest: 'e8', brush: 'green' }]);
		expect(bestMoveShapes(undefined)).toEqual([]);
		expect(bestMoveShapes('zz')).toEqual([]);
	});
});

describe('judgmentShapes', () => {
	it('simbol di petak tujuan langkah, berwarna sesuai penilaian', () => {
		const [shape] = judgmentShapes('blunder', ['e2', 'e4']);
		expect(shape.orig).toBe('e4');
		expect(shape.customSvg?.html).toContain('--judgment-blunder');
		expect(shape.customSvg?.html).toContain('??');
		expect(judgmentShapes('inaccuracy', ['a1', 'a2'])[0].customSvg?.html).toContain('?!');
	});

	it('kosong tanpa langkah terakhir', () => {
		expect(judgmentShapes('mistake', undefined)).toEqual([]);
		expect(judgmentShapes('mistake', [])).toEqual([]);
	});
});
