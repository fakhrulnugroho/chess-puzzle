<script lang="ts">
	import { resolve } from '$app/paths';
	import { ChevronDown, LoaderCircle, Play, RefreshCw } from '@lucide/svelte';
	import CopyPgnButton from '#lib/components/CopyPgnButton.svelte';
	import LevelIcon from '#lib/components/LevelIcon.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import { rankedApi } from '#lib/api/client.ts';
	import type { RankedChallenge, RankedChallengeStatus } from '#lib/api/ranked.ts';
	import { timeControlLabel } from '#lib/chess/clock.ts';
	import { formatRankedDate, gameResultLabel, rankedErrorMessage } from '#lib/ranked/flow.ts';
	import { storedRankedPgn } from '#lib/ranked/pgn.ts';
	import { signedDelta, summarize } from '#lib/ranked/rating.ts';
	import { stageInfo } from '#lib/ranked/stages.ts';

	type View =
		| { kind: 'loading' }
		| { kind: 'error'; message: string }
		| { kind: 'ready'; challenges: RankedChallenge[] };

	let view = $state.raw<View>({ kind: 'loading' });
	let attempt = $state(0);

	useShellChrome(() => ({ header: topBar }));

	// Diambil di browser: $effect tidak berjalan saat prerender. Data lokal tidak bisa dibatalkan,
	// jadi `signal` hanya menandai hasil yang sudah basi.
	$effect(() => {
		void attempt;
		const controller = new AbortController();
		rankedApi
			.list()
			.then((challenges) => {
				if (!controller.signal.aborted) view = { kind: 'ready', challenges };
			})
			.catch((err: unknown) => {
				if (!controller.signal.aborted) {
					view = { kind: 'error', message: rankedErrorMessage(err) };
				}
			});
		return () => controller.abort();
	});

	const STATUS_LABELS: Record<RankedChallengeStatus, string> = {
		active: 'Berjalan',
		completed: 'Lolos',
		abandoned: 'Diakhiri'
	};

	/** Tombol ikon di ujung baris game. */
	const iconButton =
		'flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface hover:text-fg active:opacity-80';
</script>

<svelte:head>
	<title>Riwayat Ranked · Skaq+</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title="Riwayat" eyebrow="Ranked" back="/main/ranked" backLabel="Ranked" />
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
	{:else if view.challenges.length === 0}
		<p class="text-sm text-fg-muted">Belum ada tahap yang dimainkan.</p>
	{:else}
		{#each view.challenges as challenge, index (challenge.id)}
			{@const summary = summarize(challenge)}
			<!-- Tahap terbaru dibuka agar game terakhir langsung terlihat. -->
			<details
				open={index === 0}
				class="group/stage rounded-xl border border-border bg-surface-raised"
			>
				<summary
					class="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 group-open/stage:rounded-b-none group-open/stage:border-b group-open/stage:border-border [&::-webkit-details-marker]:hidden"
				>
					<LevelIcon band={challenge.start_rating} class="size-5 shrink-0" />
					<span class="min-w-0 flex-1">
						<span class="block font-semibold">
							Tahap {stageInfo(challenge.stage)?.name ?? challenge.stage}
						</span>
						<span class="block text-xs text-fg-muted">
							{STATUS_LABELS[challenge.status]} · {formatRankedDate(challenge.created_at)} · {timeControlLabel(
								{ initialMs: challenge.initial_ms, incrementMs: challenge.increment_ms }
							)}
						</span>
						<span class="block text-xs text-fg-muted tabular-nums">
							{summary.wins} menang · {summary.draws} remis · {summary.losses} kalah
						</span>
					</span>
					<span class="shrink-0 text-right tabular-nums">
						<span class="block font-bold">{summary.current}</span>
						<span class="block text-xs text-fg-muted">puncak {summary.peak}</span>
					</span>
					<ChevronDown
						class="size-5 shrink-0 text-fg-muted transition-transform group-open/stage:rotate-180"
						aria-hidden="true"
					/>
				</summary>

				{#if challenge.games.length === 0}
					<p class="px-4 py-3 text-sm text-fg-muted">Belum ada game.</p>
				{:else}
					<ol>
						{#each [...challenge.games].reverse() as game (game.game_number)}
							{@const pgn = storedRankedPgn(challenge, game)}
							<li
								class="flex min-h-14 items-center gap-3 border-t border-border px-4 py-2.5 first:border-t-0"
							>
								<span class="min-w-0 flex-1">
									<span class="block text-sm font-medium">
										{gameResultLabel(game) ?? 'Berjalan'}
									</span>
									<span class="block text-xs text-fg-muted">
										#{game.game_number} · Maia {game.maia_elo} · kamu {game.player_color === 'white'
											? 'putih'
											: 'hitam'}
									</span>
								</span>
								{#if game.rating_delta !== null && game.rating_after !== null}
									<span class="shrink-0 text-right tabular-nums">
										<span class="block font-semibold">{game.rating_after}</span>
										<span class="block text-xs text-fg-muted">
											{signedDelta(game.rating_delta)}
										</span>
									</span>
								{/if}
								{#if pgn}
									<span class="-mr-2.5 flex shrink-0">
										<a
											href="{resolve(
												'/main/ranked/riwayat/game'
											)}?c={challenge.id}&g={game.game_number}"
											aria-label="Putar ulang game #{game.game_number}"
											title="Putar ulang"
											class={iconButton}
										>
											<Play class="size-5" aria-hidden="true" />
										</a>
										<CopyPgnButton {pgn} compact class={iconButton} />
									</span>
								{/if}
							</li>
						{/each}
					</ol>
				{/if}
			</details>
		{/each}
	{/if}
</section>
