import { describe, expect, it } from 'vitest';
import { isRushMode } from './puzzle-rush';

describe('isRushMode', () => {
	it('hanya menerima mode yang dikenal', () => {
		expect(isRushMode('blitz_3m')).toBe(true);
		expect(isRushMode('survival')).toBe(true);
		expect(isRushMode('blitz_1m')).toBe(false);
		expect(isRushMode(null)).toBe(false);
	});
});
