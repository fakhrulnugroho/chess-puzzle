<script lang="ts">
	import { page } from '$app/state';
	import { LoaderCircle, RefreshCw } from '@lucide/svelte';
	import GameReplay from '#lib/components/GameReplay.svelte';
	import ReviewPanel from '#lib/components/ReviewPanel.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import { rankedApi } from '#lib/api/client.ts';
	import type { GameAnalysis, RankedChallenge, RankedGame } from '#lib/api/ranked.ts';
	import { gameMetrics } from '#lib/analysis/metrics.ts';
	import { parseReplay, type Replay } from '#lib/chess/replay.ts';
	import { RankedNotFoundError } from '#lib/ranked/local.ts';
	import { gameResultLabel, parseRankedGameRef, rankedErrorMessage } from '#lib/ranked/flow.ts';
	import { storedRankedPgn } from '#lib/ranked/pgn.ts';
	import { stageInfo } from '#lib/ranked/stages.ts';

	type View =
		| { kind: 'loading' }
		/** `retry`: gagal sementara, tampilkan "Coba lagi". */
		| { kind: 'error'; message: string; retry: boolean }
		| { kind: 'ready'; challenge: RankedChallenge; game: RankedGame; replay: Replay };

	const NOT_FOUND = 'Game tidak ditemukan.';

	let view = $state.raw<View>({ kind: 'loading' });
	/** Naik saat user menekan "Coba lagi"; memicu $effect pemuat. */
	let attempt = $state(0);
	/** Analisis yang baru selesai di layar ini; menggantikan yang dibawa `view.game`. */
	let analyzed = $state.raw<GameAnalysis | null>(null);

	/** Analisis game yang dilihat: yang baru selesai, atau yang sudah tersimpan. */
	const analysis = $derived(view.kind === 'ready' ? (analyzed ?? view.game.analysis) : undefined);
	/** Penilaian langkah pemain untuk strip langkah dan papan; kosong bila belum dianalisis. */
	const marks = $derived(
		view.kind === 'ready' && analysis
			? gameMetrics(analysis.evals, view.game.player_color).judgments
			: undefined
	);

	const title = $derived(view.kind === 'ready' ? `Game #${view.game.game_number}` : 'Putar ulang');
	const eyebrow = $derived.by(() => {
		if (view.kind !== 'ready') return 'Ranked';
		const stage = stageInfo(view.challenge.stage)?.name ?? view.challenge.stage;
		const result = gameResultLabel(view.game);
		return result ? `Tahap ${stage} · ${result}` : `Tahap ${stage}`;
	});

	// Layar putar ulang memakai mode fokus agar papan mendapat tinggi penuh.
	useShellChrome(() => ({ header: topBar, nav: view.kind !== 'ready' }));

	/** Game dengan PGN yang bisa diputar ulang, atau pesan mengapa tidak bisa. */
	function load(challenge: RankedChallenge, gameNumber: number): View {
		const game = challenge.games.find((item) => item.game_number === gameNumber);
		if (!game) return { kind: 'error', message: NOT_FOUND, retry: false };
		const pgn = storedRankedPgn(challenge, game);
		if (pgn === null) {
			return { kind: 'error', message: 'Game ini belum bisa diputar ulang.', retry: false };
		}
		const replay = parseReplay(pgn);
		if (!replay) return { kind: 'error', message: 'PGN game ini tidak terbaca.', retry: false };
		return { kind: 'ready', challenge, game, replay };
	}

	// Query dibaca di browser saja: url.searchParams tidak boleh diakses saat prerender.
	$effect(() => {
		void attempt;
		const ref = parseRankedGameRef(page.url.searchParams.get('c'), page.url.searchParams.get('g'));
		if (ref === null) {
			view = { kind: 'error', message: NOT_FOUND, retry: false };
			return;
		}
		const controller = new AbortController();
		view = { kind: 'loading' };
		analyzed = null;
		rankedApi
			.get(ref.challengeId)
			.then((challenge) => {
				if (!controller.signal.aborted) view = load(challenge, ref.gameNumber);
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				const missing = err instanceof RankedNotFoundError;
				view = {
					kind: 'error',
					message: missing ? NOT_FOUND : rankedErrorMessage(err),
					retry: !missing
				};
			});
		return () => controller.abort();
	});
</script>

<svelte:head>
	<title>Putar ulang · Ranked · Skaq+</title>
</svelte:head>

{#snippet topBar()}
	<TopBar {title} {eyebrow} back="/main/ranked/riwayat" backLabel="Riwayat Ranked" />
{/snippet}

{#if view.kind === 'ready'}
	{@const ready = view}
	{#snippet review()}
		<ReviewPanel
			challengeId={ready.challenge.id}
			gameNumber={ready.game.game_number}
			moves={ready.game.moves}
			playerColor={ready.game.player_color}
			analysis={ready.game.analysis}
			compact
			onanalyzed={(done: GameAnalysis) => (analyzed = done)}
		/>
	{/snippet}
	<GameReplay
		replay={ready.replay}
		playerColor={ready.game.player_color}
		opponentLabel="Maia {ready.game.maia_elo}"
		review={ready.game.moves.length > 0 ? review : undefined}
		{marks}
		best={analysis?.best}
	/>
{:else if view.kind === 'loading'}
	<p class="flex items-center gap-2 text-sm text-fg-muted" role="status">
		<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
		Memuat game…
	</p>
{:else}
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
		{/if}
	</div>
{/if}
