<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Check, ExternalLink, LoaderCircle, RefreshCw, X } from '@lucide/svelte';
	import { puzzleRushApi } from '#lib/api/client.ts';
	import { errorMessage } from '#lib/api/puzzle.ts';
	import type { RushRun } from '#lib/api/puzzle-rush.ts';
	import { formatDuration } from '#lib/practice/flow.ts';
	import { RushRunNotFoundError } from '#lib/rush/local.ts';
	import { RUSH_MODES, formatRunDate, lichessPuzzleUrl, parseRunId } from '#lib/rush/rules.ts';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';

	type State =
		| { kind: 'loading' }
		/** `retry`: gagal sementara, tampilkan "Coba lagi". */
		| { kind: 'error'; message: string; retry: boolean }
		| { kind: 'ready'; run: RushRun };

	const NOT_FOUND = 'Run tidak ditemukan.';

	let view = $state.raw<State>({ kind: 'loading' });
	/** Naik saat user menekan "Coba lagi"; memicu $effect pemuat. */
	let attempt = $state(0);

	const title = $derived(
		view.kind === 'ready' ? `Puzzle Rush ${RUSH_MODES[view.run.mode].label}` : 'Detail run'
	);

	useShellChrome(() => ({ header: topBar }));

	// Query dibaca di browser saja: url.searchParams tidak boleh diakses saat prerender.
	$effect(() => {
		void attempt;
		const id = parseRunId(page.url.searchParams.get('id'));
		if (id === null) {
			view = { kind: 'error', message: NOT_FOUND, retry: false };
			return;
		}
		const controller = new AbortController();
		view = { kind: 'loading' };
		puzzleRushApi
			.getRun(id)
			.then((run) => {
				if (controller.signal.aborted) return;
				view = { kind: 'ready', run };
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				const missing = err instanceof RushRunNotFoundError;
				view = {
					kind: 'error',
					message: missing ? NOT_FOUND : errorMessage(err),
					retry: !missing
				};
			});
		return () => controller.abort();
	});
</script>

<svelte:head>
	<title>Detail run · Puzzle Rush · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar {title} eyebrow="Puzzle Rush" back="/puzzle/rush" backLabel="Puzzle Rush" />
{/snippet}

<section class="flex flex-col gap-6">
	{#if view.kind === 'loading'}
		<p class="flex items-center gap-2 text-sm text-fg-muted" role="status">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			Memuat run…
		</p>
	{:else if view.kind === 'error'}
		<div class="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4">
			<p class="text-sm">{view.message}</p>
			{#if view.retry}
				<button
					type="button"
					onclick={() => attempt++}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold transition-colors active:bg-surface"
				>
					<RefreshCw class="size-4" aria-hidden="true" />
					Coba lagi
				</button>
			{:else}
				<a
					href={resolve('/puzzle/rush')}
					class="flex min-h-11 items-center justify-center rounded-xl border border-border text-sm font-semibold transition-colors active:bg-surface"
				>
					Kembali ke Puzzle Rush
				</a>
			{/if}
		</div>
	{:else}
		{@const run = view.run}
		<div
			class="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface-raised p-5"
		>
			<p class="text-sm text-fg-muted">{formatRunDate(run.ended_at)}</p>
			<p class="text-5xl font-bold tabular-nums">{run.score}</p>
			<p class="text-sm text-fg-muted">
				puzzle benar · {run.strikes} salah · {formatDuration(run.duration_ms)}
			</p>
		</div>

		<div class="flex flex-col gap-2">
			<h2 class="font-semibold">Puzzle</h2>
			<ol class="overflow-hidden rounded-xl border border-border bg-surface-raised">
				{#each run.puzzles as puzzle (puzzle.position)}
					{@const url = lichessPuzzleUrl(puzzle.puzzle_id)}
					<li
						class="flex min-h-11 items-center gap-3 border-t border-border px-4 py-2 first:border-t-0"
					>
						<span class="w-6 text-sm text-fg-muted tabular-nums">{puzzle.position}</span>
						{#if puzzle.solved}
							<Check class="size-4 shrink-0 text-accent" aria-label="Benar" />
						{:else}
							<X class="size-4 shrink-0 text-judgment-blunder" aria-label="Salah" />
						{/if}
						<span class="flex-1 text-sm tabular-nums">Rating {puzzle.rating}</span>
						<span class="text-sm text-fg-muted tabular-nums">
							{formatDuration(puzzle.duration_ms)}
						</span>
						{#if url}
							<!-- eslint-disable svelte/no-navigation-without-resolve -- tautan eksternal ke Lichess -->
							<a
								href={url}
								target="_blank"
								rel="noopener noreferrer"
								aria-label="Buka puzzle {puzzle.position} di Lichess"
								class="-me-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted hover:text-fg"
							>
								<ExternalLink class="size-4" aria-hidden="true" />
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{/if}
					</li>
				{/each}
			</ol>
		</div>
	{/if}
</section>
