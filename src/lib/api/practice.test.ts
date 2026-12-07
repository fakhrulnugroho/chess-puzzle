import { describe, expect, it } from 'vitest';
import { runSessionRef } from './practice';

const REF = { collection: 'alekhine-defense', band: 1200, number: 1 };

describe('runSessionRef', () => {
	it('memetakan session_number ke number dan membawa band', () => {
		expect(
			runSessionRef({ collection: 'alekhine-defense', band: 1200, session_number: 1 })
		).toEqual(REF);
	});
});
