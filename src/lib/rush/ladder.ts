// Penyusun tangga Puzzle Rush, mengikuti `Ladder` di api/internal/service/puzzle_rush_service.go:
// tiap langkah mengambil puzzle acak yang belum pernah dicoba dari bucket-nya, kekurangannya diisi
// puzzle yang paling lama tidak dicoba, lalu diurutkan menurut rating. Pengacaknya PRNG sendiri
// ber-seed, jadi tangga untuk seed yang sama tidak sama dengan buatan server; seed hanya menjamin
// hasil yang sama untuk pool dan riwayat yang sama di perangkat ini.

import type { RushMode, RushPuzzle } from '#lib/api/puzzle-rush.ts';
import type { RushPoolFile } from './pool.ts';

/** Seed terbesar; sama dengan batas server agar tetap aman sebagai number JavaScript. */
export const MAX_RUSH_SEED = Number.MAX_SAFE_INTEGER;

/** Seed acak 0..`MAX_RUSH_SEED`. */
export function newSeed(source: Pick<Crypto, 'getRandomValues'>): number {
	const [high, low] = source.getRandomValues(new Uint32Array(2));
	return (high & 0x1fffff) * 2 ** 32 + low;
}

/** PRNG mulberry32: bilangan 0 ≤ x < 1 yang deterministik untuk seed yang sama. */
export function seededRandom(seed: number): () => number {
	let state = ((seed % 2 ** 32) ^ Math.floor(seed / 2 ** 32)) >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
}

function shuffle<T>(items: T[], random: () => number): T[] {
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[items[i], items[j]] = [items[j], items[i]];
	}
	return items;
}

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Tangga mode `mode`, terurut dari yang termudah. `tried` memetakan id puzzle yang pernah muncul di
 * run tersimpan ke waktu (ISO) run terakhir yang memuatnya.
 */
export function buildLadder(
	pool: RushPoolFile,
	mode: RushMode,
	tried: ReadonlyMap<string, string>,
	seed: number
): RushPuzzle[] {
	const random = seededRandom(seed);
	const ladder: RushPuzzle[] = [];
	for (const step of pool.ladders[mode]) {
		const bucket = pool.buckets[step.bucket].puzzles;
		const fresh = shuffle(
			bucket.filter((puzzle) => !tried.has(puzzle.id)),
			random
		);
		const picked = fresh.slice(0, step.count);
		const short = step.count - picked.length;
		if (short > 0) {
			const stale = bucket
				.filter((puzzle) => tried.has(puzzle.id))
				.sort((a, b) => byString(tried.get(a.id)!, tried.get(b.id)!) || byString(a.id, b.id));
			picked.push(...stale.slice(0, short));
		}
		picked.sort((a, b) => a.rating - b.rating || byString(a.id, b.id));
		ladder.push(...picked);
	}
	return ladder;
}
