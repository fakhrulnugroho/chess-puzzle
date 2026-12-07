// Pengambil isi puzzle run, dengan cache agar puzzle berikutnya bisa diambil lebih dulu selagi
// puzzle sekarang dimainkan.

import type { RequestOptions } from '#lib/api/http.ts';
import type { PracticeRun } from '#lib/api/practice.ts';
import type { Puzzle } from '#lib/api/puzzle.ts';

/** Isi puzzle `id`, atau `null` bila puzzle itu tidak ada lagi. */
export type FetchPuzzle = (id: string, options?: RequestOptions) => Promise<Puzzle | null>;

/**
 * Sumber isi puzzle sebuah run: salinan yang tersimpan di run bila ada, selain itu `fallback`
 * (berkas band), untuk run yang dimulai sebelum salinan itu disimpan.
 */
export function runPuzzleSource(
	run: Pick<PracticeRun, 'puzzles'>,
	fallback: FetchPuzzle
): FetchPuzzle {
	const contents = new Map(run.puzzles.map((puzzle) => [puzzle.puzzle_id, puzzle.content]));
	return (id, options) => {
		const content = contents.get(id);
		return content ? Promise.resolve({ id, ...content }) : fallback(id, options);
	};
}

export class PuzzleLoader {
	readonly #fetch: FetchPuzzle;
	readonly #cache = new Map<string, Promise<Puzzle | null>>();
	readonly #controller = new AbortController();

	constructor(fetchPuzzle: FetchPuzzle) {
		this.#fetch = fetchPuzzle;
	}

	/**
	 * Isi puzzle `id`, atau `null` bila puzzle hilang setelah dataset dibangun ulang. Error ditolak
	 * dan tidak disimpan di cache, jadi bisa dicoba lagi.
	 */
	load(id: string): Promise<Puzzle | null> {
		const cached = this.#cache.get(id);
		if (cached) return cached;
		const promise = this.#fetch(id, { signal: this.#controller.signal }).catch((error: unknown) => {
			this.#cache.delete(id);
			throw error;
		});
		this.#cache.set(id, promise);
		return promise;
	}

	/** Ambil lebih dulu tanpa menunggu; kegagalannya diabaikan sampai `load` dipanggil lagi. */
	prefetch(id: string): void {
		this.load(id).catch(() => {});
	}

	/** Batalkan semua pengambilan yang masih berjalan. */
	dispose(): void {
		this.#controller.abort();
		this.#cache.clear();
	}
}
