import { describe, expect, it } from 'vitest';
import { isActive } from './nav';

describe('isActive', () => {
	it('mengaktifkan beranda hanya di path root', () => {
		expect(isActive('/', '/')).toBe(true);
		expect(isActive('/puzzle', '/')).toBe(false);
	});

	it('mengaktifkan menu di path yang sama persis', () => {
		expect(isActive('/puzzle', '/puzzle')).toBe(true);
	});

	it('mengaktifkan menu di sub-path', () => {
		expect(isActive('/puzzle/abc123', '/puzzle')).toBe(true);
	});

	it('tidak mengaktifkan menu untuk path yang hanya berawalan sama', () => {
		expect(isActive('/puzzles', '/puzzle')).toBe(false);
		expect(isActive('/riwayat', '/puzzle')).toBe(false);
	});
});
