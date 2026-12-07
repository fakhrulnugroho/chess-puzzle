import { describe, expect, it } from 'vitest';
import { runSessionRef } from './practice';

const REF = { provider: 'lichess', collection: 'alekhine-defense', number: 1 };

describe('runSessionRef', () => {
	it('memetakan session_number ke number', () => {
		expect(
			runSessionRef({ provider: 'lichess', collection: 'alekhine-defense', session_number: 1 })
		).toEqual(REF);
	});
});
