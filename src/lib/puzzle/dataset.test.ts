import { describe, expect, it } from 'vitest';
import { collectionPath } from './dataset.ts';

describe('collectionPath', () => {
	it('meng-encode slug', () => {
		expect(collectionPath('mate in 2')).toBe('sessions/mate%20in%202.json');
	});
});
