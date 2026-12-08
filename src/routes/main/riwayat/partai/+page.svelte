<script lang="ts">
	import { page } from '$app/state';
	import { LoaderCircle, RefreshCw } from '@lucide/svelte';
	import GameReplay from '#lib/components/GameReplay.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import { maiaGamesApi } from '#lib/api/client.ts';
	import type { MaiaGameRecord } from '#lib/api/maia-games.ts';
	import { errorMessage } from '#lib/api/puzzle.ts';
	import { parseReplay, type Replay } from '#lib/chess/replay.ts';
	import { MaiaGameNotFoundError } from '#lib/maia/games.ts';
	import { maiaOpponentLabel } from '#lib/maia/play.ts';
	import { formatRankedDate, gameResultLabel } from '#lib/ranked/flow.ts';
	import { parseRunId } from '#lib/rush/rules.ts';

	type View =
		| { kind: 'loading' }
		/** `retry`: gagal sementara, tampilkan "Coba lagi". */
		| { kind: 'error'; message: string; retry: boolean }
		| { kind: 'ready'; game: MaiaGameRecord; replay: Replay };

	const NOT_FOUND = 'Partai tidak ditemukan.';

	let view = $state.raw<View>({ kind: 'loading' });
	/** Naik saat user menekan "Coba lagi"; memicu $effect pemuat. */
	let attempt = $state(0);

	const opponentLabel = $derived(
		view.kind === 'ready' ? maiaOpponentLabel(view.game.maia_elo) : ''
	);
	const title = $derived(view.kind === 'ready' ? `Lawan ${opponentLabel}` : 'Putar ulang');
	const eyebrow = $derived(
		view.kind === 'ready'
			? `${gameResultLabel(view.game)} · ${formatRankedDate(view.game.ended_at)}`
			: 'Lawan Maia'
	);

	// Layar putar ulang memakai mode fokus agar papan mendapat tinggi penuh.
	useShellChrome(() => ({ header: topBar, nav: view.kind !== 'ready' }));

	/** Partai dengan PGN yang bisa diputar ulang, atau pesan mengapa tidak bisa. */
	function load(game: MaiaGameRecord): View {
		if (game.pgn === null) {
			return { kind: 'error', message: 'Partai ini tidak bisa diputar ulang.', retry: false };
		}
		const replay = parseReplay(game.pgn);
		if (!replay) return { kind: 'error', message: 'PGN partai ini tidak terbaca.', retry: false };
		return { kind: 'ready', game, replay };
	}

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
		maiaGamesApi
			.get(id)
			.then((game) => {
				if (!controller.signal.aborted) view = load(game);
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				const missing = err instanceof MaiaGameNotFoundError;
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
	<title>Putar ulang · Lawan Maia · Skaq+</title>
</svelte:head>

{#snippet topBar()}
	<TopBar {title} {eyebrow} back="/main/riwayat" backLabel="Riwayat partai" />
{/snippet}

{#if view.kind === 'ready'}
	<GameReplay replay={view.replay} playerColor={view.game.player_color} {opponentLabel} />
{:else if view.kind === 'loading'}
	<p class="flex items-center gap-2 text-sm text-fg-muted" role="status">
		<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
		Memuat partai…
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
