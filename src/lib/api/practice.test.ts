import { describe, expect, it } from 'vitest';
import { runSessionRef } from './practice';

const REF = { collection: 'alekhine-defense', number: 1 };

describe('runSessionRef', () => {
	it('memetakan session_number ke number', () => {
		expect(runSessionRef({ collection: 'alekhine-defense', session_number: 1 })).toEqual(REF);
	});
});
