<script lang="ts">
	import { resolve } from '$app/paths';
	import { LoaderCircle, Play, RefreshCw } from '@lucide/svelte';
	import CopyPgnButton from '#lib/components/CopyPgnButton.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import { maiaGamesApi } from '#lib/api/client.ts';
	import type { MaiaGameRecord } from '#lib/api/maia-games.ts';
	import { errorMessage } from '#lib/api/puzzle.ts';
	import { timeControlLabel } from '#lib/chess/clock.ts';
	import { maiaOpponentLabel } from '#lib/maia/play.ts';
	import { formatRankedDate, gameResultLabel } from '#lib/ranked/flow.ts';

	type View =
		| { kind: 'loading' }
		| { kind: 'error'; message: string }
		| { kind: 'ready'; games: MaiaGameRecord[] };

	let view = $state.raw<View>({ kind: 'loading' });
	let attempt = $state(0);

	useShellChrome(() => ({ header: topBar }));

	// Diambil di browser: $effect tidak berjalan saat prerender. Data lokal tidak bisa dibatalkan,
	// jadi `signal` hanya menandai hasil yang sudah basi.
	$effect(() => {
		void attempt;
		const controller = new AbortController();
		maiaGamesApi
			.list()
			.then((games) => {
				if (!controller.signal.aborted) view = { kind: 'ready', games };
			})
			.catch((err: unknown) => {
				if (!controller.signal.aborted) view = { kind: 'error', message: errorMessage(err) };
			});
		return () => controller.abort();
	});

	function timeControlOf(game: MaiaGameRecord) {
		return game.initial_ms === null || game.increment_ms === null
			? null
			: { initialMs: game.initial_ms, incrementMs: game.increment_ms };
	}

	/** Tombol ikon di ujung baris partai. */
	const iconButton =
		'flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface hover:text-fg active:opacity-80';
</script>

<svelte:head>
	<title>Riwayat partai · Lawan Maia · Skaq+</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title="Riwayat partai" eyebrow="Lawan Maia" back="/main" backLabel="Lawan Maia" />
{/snippet}

<section class="flex flex-col gap-3">
	{#if view.kind === 'loading'}
		<p class="flex items-center gap-2 text-sm text-fg-muted" role="status">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			Memuat riwayat…
		</p>
	{:else if view.kind === 'error'}
		<div class="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4">
			<p class="text-sm">{view.message}</p>
			<button
				type="button"
				onclick={() => attempt++}
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-semibold transition-colors active:bg-surface"
			>
				<RefreshCw class="size-4" aria-hidden="true" />
				Coba lagi
			</button>
		</div>
	{:else if view.games.length === 0}
		<p class="text-sm text-fg-muted">Belum ada partai yang selesai.</p>
	{:else}
		<ol class="rounded-xl border border-border bg-surface-raised">
			{#each view.games as game (game.id)}
				<li
					class="flex min-h-14 items-center gap-3 border-t border-border px-4 py-2.5 first:border-t-0"
				>
					<span class="min-w-0 flex-1">
						<span class="block text-sm font-medium">{gameResultLabel(game)}</span>
						<span class="block text-xs text-fg-muted">
							{maiaOpponentLabel(game.maia_elo)} · kamu {game.player_color === 'white'
								? 'putih'
								: 'hitam'} · {timeControlLabel(timeControlOf(game))}
						</span>
						<span class="block text-xs text-fg-muted">{formatRankedDate(game.ended_at)}</span>
					</span>
					{#if game.pgn}
						<span class="-mr-2.5 flex shrink-0">
							<a
								href="{resolve('/main/riwayat/partai')}?id={game.id}"
								aria-label="Putar ulang partai"
								title="Putar ulang"
								class={iconButton}
							>
								<Play class="size-5" aria-hidden="true" />
							</a>
							<CopyPgnButton pgn={game.pgn} compact class={iconButton} />
						</span>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
</section>
