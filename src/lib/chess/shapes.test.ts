import { describe, expect, it } from 'vitest';
import { bestMoveShapes } from './shapes.ts';

describe('bestMoveShapes', () => {
	it('panah hijau untuk langkah UCI yang sah bentuknya', () => {
		expect(bestMoveShapes('e7e8q')).toEqual([{ orig: 'e7', dest: 'e8', brush: 'green' }]);
		expect(bestMoveShapes(undefined)).toEqual([]);
		expect(bestMoveShapes('zz')).toEqual([]);
	});
});
