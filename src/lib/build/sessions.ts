// Pembagian puzzle sebuah koleksi ke sesi latihan.

import type { RawCollection, RawPuzzle, RawSessionFile } from '#lib/puzzle/dataset.ts';
import type { SessionRules } from './config.ts';
import { compare } from './row.ts';

/**
 * Membagi setiap puzzle koleksi ke tepat satu sesi berisi `size` puzzle, diurut rating lalu ID,
 * jadi sesi 1 berisi yang termudah dan tiap sesi berikutnya sama atau lebih sulit. Bila jumlahnya
 * bukan kelipatan `size`, sisanya jadi sesi terakhir yang lebih pendek, atau digabung ke sesi
 * sebelumnya bila kurang dari `minLast` (0 tidak pernah menggabung). Puzzle yang ada di beberapa
 * set diambil sekali, dari set pertama menurut urutan katalog. Hasil latihan merujuk sesi menurut
 * nomornya, jadi masukan yang sama harus selalu menghasilkan sesi yang sama.
 */
export function generateSessions(
	provider: string,
	collection: RawCollection,
	readSet: (file: string) => RawPuzzle[],
	rules: SessionRules
): RawSessionFile {
	const { size, minLast } = rules;
	if (!Number.isInteger(size) || size < 1)
		throw new Error(`sessions.size minimal 1, dapat ${size}`);
	if (!Number.isInteger(minLast) || minLast < 0 || minLast > size) {
		throw new Error(`sessions.minLast harus 0 sampai size (${size}), dapat ${minLast}`);
	}

	const entries: { id: string; set: string; rating: number }[] = [];
	const seen = new Set<string>();
	for (const set of collection.sets) {
		if (set.mode !== 'solve') continue;
		for (const puzzle of readSet(set.file)) {
			if (seen.has(puzzle.id)) continue;
			seen.add(puzzle.id);
			if (!puzzle.rating) {
				throw new Error(`${provider}/${collection.slug}: puzzle ${puzzle.id} tanpa rating`);
			}
			entries.push({ id: puzzle.id, set: set.slug, rating: puzzle.rating });
		}
	}
	if (entries.length === 0) throw new Error(`${provider}/${collection.slug} tidak punya puzzle`);
	entries.sort((a, b) => a.rating - b.rating || compare(a.id, b.id));

	const sessions: RawSessionFile['sessions'] = [];
	for (let start = 0; start < entries.length;) {
		let end = Math.min(start + size, entries.length);
		const rest = entries.length - end;
		if (rest > 0 && rest < minLast) end = entries.length;
		sessions.push({
			number: sessions.length + 1,
			puzzles: entries.slice(start, end).map(({ id, set }) => ({ id, set }))
		});
		start = end;
	}
	return { provider, collection: collection.slug, total: entries.length, sessions };
}
