// Pembagian puzzle satu koleksi di satu band ke sesi latihan.

import type { SessionRules } from './config.ts';
import { compare } from './row.ts';

/** Memeriksa aturan sesi; dipanggil sebelum dump dibaca. */
export function checkSessionRules(rules: SessionRules) {
	const { size, minLast } = rules;
	if (!Number.isInteger(size) || size < 1)
		throw new Error(`sessions.size minimal 1, dapat ${size}`);
	if (!Number.isInteger(minLast) || minLast < 0 || minLast > size) {
		throw new Error(`sessions.minLast harus 0 sampai size (${size}), dapat ${minLast}`);
	}
}

/**
 * Membagi setiap puzzle ke tepat satu sesi berisi `size` puzzle, diurut rating lalu ID, jadi sesi 1
 * berisi yang termudah dan tiap sesi berikutnya sama atau lebih sulit. Bila jumlahnya bukan
 * kelipatan `size`, sisanya jadi sesi terakhir yang lebih pendek, atau digabung ke sesi sebelumnya
 * bila kurang dari `minLast` (0 tidak pernah menggabung). Hasil latihan merujuk sesi menurut
 * nomornya, jadi masukan yang sama harus selalu menghasilkan sesi yang sama.
 */
export function generateSessions<T extends { id: string; rating?: number }>(
	where: string,
	puzzles: T[],
	rules: SessionRules
): T[][] {
	checkSessionRules(rules);
	const { size, minLast } = rules;
	if (puzzles.length === 0) throw new Error(`${where} tidak punya puzzle`);
	const entries = puzzles.map((puzzle) => {
		if (!puzzle.rating) throw new Error(`${where}: puzzle ${puzzle.id} tanpa rating`);
		return { puzzle, rating: puzzle.rating };
	});
	entries.sort((a, b) => a.rating - b.rating || compare(a.puzzle.id, b.puzzle.id));

	const sessions: T[][] = [];
	for (let start = 0; start < entries.length;) {
		let end = Math.min(start + size, entries.length);
		const rest = entries.length - end;
		if (rest > 0 && rest < minLast) end = entries.length;
		sessions.push(entries.slice(start, end).map(({ puzzle }) => puzzle));
		start = end;
	}
	return sessions;
}
