import { describe, expect, it } from 'vitest';
import { activeHref, isActive, navItems } from './nav';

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

describe('activeHref', () => {
	it('memilih menu yang path-nya sama persis', () => {
		expect(activeHref('/', navItems)).toBe('/');
		expect(activeHref('/main', navItems)).toBe('/main');
		expect(activeHref('/puzzle', navItems)).toBe('/puzzle');
	});

	it('memilih menu bersarang, bukan induknya', () => {
		expect(activeHref('/main/ranked', navItems)).toBe('/main/ranked');
		expect(activeHref('/main/ranked/riwayat', navItems)).toBe('/main/ranked');
	});

	it('memilih induk untuk sub-path tanpa menu sendiri', () => {
		expect(activeHref('/puzzle/rush', navItems)).toBe('/puzzle');
	});

	it('mengembalikan null bila tidak ada menu yang aktif', () => {
		expect(activeHref('/pengaturan', navItems)).toBeNull();
	});
});
