import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '#lib/api/http.ts';
import type { PracticeRunPuzzle } from '#lib/api/practice.ts';
import type { Puzzle } from '#lib/api/puzzle.ts';
import { PuzzleLoader, runPuzzleSource, type FetchPuzzle } from './loader';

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

describe('runPuzzleSource', () => {
	function runPuzzle(puzzleId: string, content?: PracticeRunPuzzle['content']): PracticeRunPuzzle {
		return {
			position: 1,
			puzzle_id: puzzleId,
			set: 's',
			status: 'pending',
			first_try: null,
			wrong_moves: 0,
			duration_ms: null,
			answered_at: null,
			content
		};
	}

	it('memakai salinan isi puzzle di run tanpa memanggil fallback', async () => {
		const fallback = vi.fn<FetchPuzzle>();
		const content = { ...PUZZLE, rating: 1300, alternatives: [{ ply: 0, moves: ['a1a3'] }] };
		const source = runPuzzleSource({ puzzles: [runPuzzle('lichess:a', content)] }, fallback);
		await expect(source('lichess:a')).resolves.toEqual({ ...content, id: 'lichess:a' });
		expect(fallback).not.toHaveBeenCalled();
	});

	it('puzzle tanpa salinan diambil lewat fallback', async () => {
		const fallback = vi.fn<FetchPuzzle>().mockResolvedValue(PUZZLE);
		const source = runPuzzleSource({ puzzles: [runPuzzle('lichess:a')] }, fallback);
		const signal = new AbortController().signal;
		await expect(source('lichess:a', { signal })).resolves.toBe(PUZZLE);
		expect(fallback).toHaveBeenCalledWith('lichess:a', { signal });
	});
});
