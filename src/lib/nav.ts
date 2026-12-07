import type { RouteId } from '$app/types';
import { House, Puzzle, Swords, type LucideIcon } from '@lucide/svelte';

export type NavItem = {
	/** Route statis tanpa parameter, agar bisa dipakai langsung dengan resolve(). */
	href: RouteId;
	label: string;
	icon: LucideIcon;
};

/** Menu utama; dipakai bottom nav. */
export const navItems: NavItem[] = [
	{ href: '/', label: 'Beranda', icon: House },
	{ href: '/puzzle', label: 'Puzzle', icon: Puzzle },
	{ href: '/main', label: 'Main', icon: Swords }
];

/**
 * Menu aktif bila path sama persis atau berada di bawahnya.
 * Beranda (`/`) hanya aktif di path `/` agar tidak menyala di semua halaman.
 */
export function isActive(pathname: string, href: string): boolean {
	if (href === '/') return pathname === '/';
	return pathname === href || pathname.startsWith(`${href}/`);
}
