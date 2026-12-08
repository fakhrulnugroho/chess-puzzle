import type { RouteId } from '$app/types';
import { House, Puzzle, Swords, Trophy, type LucideIcon } from '@lucide/svelte';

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
	{ href: '/main', label: 'Main', icon: Swords },
	{ href: '/main/ranked', label: 'Ranked', icon: Trophy }
];

/**
 * Menu aktif bila path sama persis atau berada di bawahnya.
 * Beranda (`/`) hanya aktif di path `/` agar tidak menyala di semua halaman.
 */
export function isActive(pathname: string, href: string): boolean {
	if (href === '/') return pathname === '/';
	return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Menu yang menyala untuk `pathname`: dari menu yang aktif, yang `href`-nya paling panjang,
 * agar menu bersarang (`/main/ranked`) tidak ikut menyalakan induknya (`/main`).
 * `null` bila tidak ada menu yang aktif, mis. di `/pengaturan`.
 */
export function activeHref(pathname: string, items: readonly NavItem[]): string | null {
	let best: string | null = null;
	for (const { href } of items) {
		if (isActive(pathname, href) && (best === null || href.length > best.length)) best = href;
	}
	return best;
}
