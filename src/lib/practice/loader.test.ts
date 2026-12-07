import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/http.ts';
import type { Puzzle } from '#lib/api/puzzle.ts';
import { PuzzleLoader, type FetchPuzzle } from './loader';

const PUZZLE: Puzzle = { id: 'lichess:a', fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: ['a1a2'] };

describe('PuzzleLoader', () => {
	it('memakai ulang hasil prefetch tanpa fetch kedua', async () => {
		const fetchPuzzle = vi.fn<FetchPuzzle>().mockResolvedValue(PUZZLE);
		const loader = new PuzzleLoader(fetchPuzzle);
		loader.prefetch('lichess:a');
		await expect(loader.load('lichess:a')).resolves.toBe(PUZZLE);
		expect(fetchPuzzle).toHaveBeenCalledOnce();
	});

	it('puzzle yang tidak ada diteruskan sebagai null dan disimpan di cache', async () => {
		const fetchPuzzle = vi.fn<FetchPuzzle>().mockResolvedValue(null);
		const loader = new PuzzleLoader(fetchPuzzle);
		await expect(loader.load('lichess:x')).resolves.toBeNull();
		await expect(loader.load('lichess:x')).resolves.toBeNull();
		expect(fetchPuzzle).toHaveBeenCalledOnce();
	});

	it('error lain ditolak dan bisa dicoba lagi', async () => {
		const fetchPuzzle = vi
			.fn<FetchPuzzle>()
			.mockRejectedValueOnce(new ApiError(0, 'Failed to fetch'))
			.mockResolvedValue(PUZZLE);
		const loader = new PuzzleLoader(fetchPuzzle);
		await expect(loader.load('lichess:a')).rejects.toMatchObject({ status: 0 });
		await expect(loader.load('lichess:a')).resolves.toBe(PUZZLE);
		expect(fetchPuzzle).toHaveBeenCalledTimes(2);
	});

	it('dispose membatalkan pengambilan yang berjalan', () => {
		const fetchPuzzle = vi.fn<FetchPuzzle>(() => new Promise(() => {}));
		const loader = new PuzzleLoader(fetchPuzzle);
		loader.prefetch('lichess:a');
		loader.dispose();
		expect(fetchPuzzle.mock.calls[0][1]?.signal?.aborted).toBe(true);
	});
});
