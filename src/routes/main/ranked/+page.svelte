<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Check,
		ChevronRight,
		Flag,
		History,
		LoaderCircle,
		Lock,
		Play,
		RefreshCw,
		Trophy
	} from '@lucide/svelte';
	import LevelIcon from '#lib/components/LevelIcon.svelte';
	import MaiaModelPanel from '#lib/components/MaiaModelPanel.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import { rankedApi } from '#lib/api/client.ts';
	import type { RankedChallenge } from '#lib/api/ranked.ts';
	import { createGame } from '#lib/chess/saved-game.ts';
	import { TIME_CONTROLS, timeControlLabel, type TimeControl } from '#lib/chess/clock.ts';
	import { isModelCached } from '#lib/maia/client.ts';
	import { MaiaModel } from '#lib/maia/model.svelte.ts';
	import {
		abandonRequest,
		rankedErrorMessage,
		rankedGameSettings,
		resumeAction,
		type ResumeAction
	} from '#lib/ranked/flow.ts';
	import { RATING_DELTA, summarize } from '#lib/ranked/rating.ts';
	import { loadRankedGame, storeRankedGame } from '#lib/ranked/saved.ts';
	import { stageInfo, stageStatuses, type StageStatus } from '#lib/ranked/stages.ts';

	type Active = { challenge: RankedChallenge; action: ResumeAction };

	type View =
		| { kind: 'loading' }
		| { kind: 'error'; message: string }
		/** `active` bernilai `null` bila tidak ada tahap berjalan. */
		| { kind: 'ready'; stages: StageStatus[]; active: Active | null };

	let view = $state.raw<View>({ kind: 'loading' });
	/** Naik untuk memuat ulang, mis. lewat "Coba lagi" atau sesudah aksi. */
	let attempt = $state(0);
	/** Aksi (mulai tahap, mulai game, akhiri) sedang disimpan. */
	let busy = $state(false);
	let actionError = $state<string | null>(null);
	let abandonDialog = $state<HTMLDialogElement>();
	let lostDialog = $state<HTMLDialogElement>();

	const DEFAULT_TIME_CONTROL =
		TIME_CONTROLS.find((option) => timeControlLabel(option) === '10+5') ?? TIME_CONTROLS[0];
	let timeControl = $state.raw<TimeControl>(DEFAULT_TIME_CONTROL);

	/**
	 * Model Maia hanya dimuat di sini bila belum ada di perangkat, untuk diunduh; yang sudah ada
	 * dimuat di layar bermain.
	 */
	const model = new MaiaModel();
	let modelCached = $state<boolean | null>(null);
	const canPlay = $derived(modelCached === true || model.state === 'ready');

	useShellChrome(() => ({ header: topBar }));

	onMount(() => {
		void isModelCached().then((cached) => {
			modelCached = cached;
			if (!cached) void model.prepare();
		});
	});

	onDestroy(() => model.terminate());

	// Diambil di browser: $effect tidak berjalan saat prerender. Data lokal tidak bisa dibatalkan,
	// jadi `signal` hanya menandai hasil yang sudah basi.
	$effect(() => {
		void attempt;
		const controller = new AbortController();
		load()
			.then((next) => {
				if (!controller.signal.aborted) view = next;
			})
			.catch((err: unknown) => {
				if (!controller.signal.aborted) {
					view = { kind: 'error', message: rankedErrorMessage(err) };
				}
			});
		return () => controller.abort();
	});

	async function load(): Promise<View> {
		const challenges = await rankedApi.list();
		const challenge = challenges.find((item) => item.status === 'active') ?? null;
		if (!challenge) {
			// Partai di perangkat milik tahap yang sudah berakhir.
			storeRankedGame(null);
			return { kind: 'ready', stages: stageStatuses(challenges), active: null };
		}
		const action = resumeAction(challenge, loadRankedGame());
		if (action.kind === 'none' && action.discardLocal) storeRankedGame(null);
		return { kind: 'ready', stages: stageStatuses(challenges), active: { challenge, action } };
	}

	/** Jalankan aksi; galat ditampilkan dan data dimuat ulang karena keadaannya bisa berubah. */
	async function run(action: () => Promise<void>) {
		busy = true;
		actionError = null;
		try {
			await action();
		} catch (err) {
			actionError = rankedErrorMessage(err);
			attempt++;
		} finally {
			busy = false;
		}
	}

	function startStage(stage: StageStatus) {
		void run(async () => {
			await rankedApi.create({
				stage: stage.stage,
				initial_ms: timeControl.initialMs,
				increment_ms: timeControl.incrementMs
			});
			attempt++;
		});
	}

	/** Catat game berikutnya, simpan partainya di perangkat, lalu buka layar bermain. */
	function startGame(challenge: RankedChallenge) {
		void run(async () => {
			const { game, challenge: updated } = await rankedApi.startGame(challenge.id);
			const settings = rankedGameSettings(updated, game);
			if (!settings) throw new Error('Waktu tahap ini tidak didukung aplikasi.');
			storeRankedGame({
				challengeId: updated.id,
				gameNumber: game.game_number,
				game: createGame(settings),
				pendingFinish: null
			});
			await goto(resolve('/main/ranked/game'));
		});
	}

	/** Game berjalan yang partainya tidak ada di perangkat ini dicatat kalah. */
	function recordLost(challenge: RankedChallenge, gameNumber: number) {
		lostDialog?.close();
		void run(async () => {
			await rankedApi.finishGame(challenge.id, gameNumber, abandonRequest());
			attempt++;
		});
	}

	function abandonStage(challenge: RankedChallenge) {
		abandonDialog?.close();
		void run(async () => {
			await rankedApi.abandon(challenge.id);
			storeRankedGame(null);
			attempt++;
		});
	}

	function stageName(challenge: RankedChallenge): string {
		return stageInfo(challenge.stage)?.name ?? challenge.stage;
	}

	const primary =
		'flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80 disabled:opacity-60';
	const secondary =
		'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface text-sm font-medium transition-opacity active:opacity-80 disabled:opacity-60';
	const dialogClass =
		'm-auto w-[min(100%-2rem,20rem)] rounded-xl border border-border bg-surface-raised p-4 text-fg shadow-lg backdrop:bg-black/40';
</script>

<svelte:head>
	<title>Ranked · Skaq+</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title="Ranked" eyebrow="Lawan Maia" back="/main" backLabel="Lawan Maia" />
{/snippet}

<section class="flex flex-col gap-6">
	<p class="text-fg-muted">
		Naik dari Pion sampai Raja melawan Maia selevel ratingmu. Menang +{RATING_DELTA.win}, kalah −{Math.abs(
			RATING_DELTA.loss
		)}, remis 0. Capai target tahap untuk membuka tahap berikutnya.
	</p>

	{#if modelCached === false}
		<MaiaModelPanel {model} />
	{/if}

	{#if actionError}
		<p role="alert" class="rounded-xl border border-accent bg-accent-soft p-3 text-sm">
			{actionError}
		</p>
	{/if}

	{#if view.kind === 'loading'}
		<p class="flex items-center gap-2 text-sm text-fg-muted" role="status">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			Memuat Ranked…
		</p>
	{:else if view.kind === 'error'}
		<div class="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4">
			<p class="text-sm">{view.message}</p>
			<button type="button" onclick={() => attempt++} class={secondary}>
				<RefreshCw class="size-4" aria-hidden="true" />
				Coba lagi
			</button>
		</div>
	{:else}
		{@const next = view.stages.find((stage) => stage.state === 'available')}
		{#if view.active}
			{@const { challenge, action } = view.active}
			{@const summary = summarize(challenge)}
			<div class="flex flex-col gap-4 rounded-xl border border-accent bg-surface-raised p-4">
				<div class="flex items-center gap-3">
					<LevelIcon band={challenge.start_rating} class="size-8 shrink-0" />
					<div class="min-w-0 flex-1">
						<p class="text-sm text-fg-muted">
							Tahap berjalan · {timeControlLabel({
								initialMs: challenge.initial_ms,
								incrementMs: challenge.increment_ms
							})}
						</p>
						<p class="font-semibold">Tahap {stageName(challenge)}</p>
					</div>
				</div>

				<div class="flex flex-col gap-2">
					<p class="flex items-baseline justify-between gap-2">
						<span class="text-3xl font-bold tabular-nums">{summary.current}</span>
						<span class="text-sm text-fg-muted tabular-nums">target {challenge.target_rating}</span>
					</p>
					<div
						class="h-2 overflow-hidden rounded-full bg-surface"
						role="progressbar"
						aria-label="Kemajuan tahap"
						aria-valuemin={challenge.start_rating}
						aria-valuemax={challenge.target_rating}
						aria-valuenow={summary.current}
					>
						<div class="h-full rounded-full bg-accent" style:width="{summary.progress}%"></div>
					</div>
					<p class="text-sm text-fg-muted tabular-nums">
						{summary.games} game · {summary.wins} menang · {summary.draws} remis · {summary.losses} kalah
					</p>
				</div>

				{#if action.kind === 'resume' || action.kind === 'finish'}
					<a href={resolve('/main/ranked/game')} class={primary}>
						<Play class="size-4" aria-hidden="true" />
						Lanjutkan game #{action.gameNumber}
					</a>
				{:else if action.kind === 'lost'}
					<div class="flex flex-col gap-2">
						<p class="text-sm">
							Game #{action.gameNumber} masih berjalan, tetapi partainya tidak ada di perangkat ini. Game
							itu harus dicatat kalah sebelum game berikutnya.
						</p>
						<button
							type="button"
							disabled={busy}
							onclick={() => lostDialog?.showModal()}
							class={primary}
						>
							<Flag class="size-4" aria-hidden="true" />
							Catat kalah
						</button>
					</div>
					<dialog bind:this={lostDialog} aria-labelledby="lost-title" class={dialogClass}>
						<h2 id="lost-title" class="font-semibold">Catat game #{action.gameNumber} kalah?</h2>
						<p class="mt-1 text-sm text-fg-muted">
							Rating turun {Math.abs(RATING_DELTA.loss)} poin, tetapi tidak di bawah {challenge.start_rating}.
						</p>
						<form method="dialog" class="mt-4 grid grid-cols-2 gap-2">
							<button class={secondary}>Batal</button>
							<button
								type="button"
								onclick={() => recordLost(challenge, action.gameNumber)}
								class={primary}
							>
								Catat kalah
							</button>
						</form>
					</dialog>
				{:else}
					<button
						type="button"
						disabled={busy || !canPlay}
						onclick={() => startGame(challenge)}
						class={primary}
					>
						{#if busy}
							<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
						{:else}
							<Play class="size-4" aria-hidden="true" />
						{/if}
						Mulai game #{challenge.games.length + 1}
					</button>
					{#if !canPlay}
						<p class="text-center text-xs text-fg-muted">Unduh Maia dulu untuk mulai bermain.</p>
					{/if}
				{/if}

				<button
					type="button"
					disabled={busy}
					onclick={() => abandonDialog?.showModal()}
					class="min-h-11 text-sm font-medium text-fg-muted transition-opacity active:opacity-80 disabled:opacity-60"
				>
					Akhiri tahap
				</button>
			</div>

			<dialog bind:this={abandonDialog} aria-labelledby="abandon-title" class={dialogClass}>
				<h2 id="abandon-title" class="font-semibold">Akhiri tahap {stageName(challenge)}?</h2>
				<p class="mt-1 text-sm text-fg-muted">
					Tahap ini tidak lolos. Game yang masih berjalan dicatat kalah. Kamu bisa mulai lagi dari
					{challenge.start_rating}.
				</p>
				<form method="dialog" class="mt-4 grid grid-cols-2 gap-2">
					<button class={secondary}>Batal</button>
					<button type="button" onclick={() => abandonStage(challenge)} class={primary}>
						Akhiri
					</button>
				</form>
			</dialog>
		{:else if next}
			<div class="flex flex-col gap-4 rounded-xl border border-accent bg-surface-raised p-4">
				<div class="flex items-center gap-3">
					<LevelIcon band={next.start} class="size-8 shrink-0" />
					<div class="min-w-0 flex-1">
						<p class="text-sm text-fg-muted">Tahap berikutnya</p>
						<p class="font-semibold">Tahap {next.name}</p>
					</div>
					<p class="text-sm font-medium tabular-nums">{next.start} → {next.target}</p>
				</div>

				<fieldset class="flex flex-col gap-2">
					<legend class="mb-2 text-sm text-fg-muted">Waktu tiap game</legend>
					<div class="grid grid-cols-4 gap-2">
						{#each TIME_CONTROLS as option (timeControlLabel(option))}
							<button
								type="button"
								onclick={() => (timeControl = option)}
								aria-pressed={timeControl === option}
								class="min-h-11 rounded-xl border text-sm transition active:opacity-80 {timeControl ===
								option
									? 'border-accent bg-accent-soft font-semibold'
									: 'border-border bg-surface'}"
							>
								{timeControlLabel(option)}
							</button>
						{/each}
					</div>
					<p class="text-xs text-fg-muted">Waktu tidak bisa diganti sampai tahap ini selesai.</p>
				</fieldset>

				<button type="button" disabled={busy} onclick={() => startStage(next)} class={primary}>
					{#if busy}
						<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
					{:else}
						<Play class="size-4" aria-hidden="true" />
					{/if}
					Mulai tahap {next.name}
				</button>
			</div>
		{:else}
			<div
				class="flex flex-col items-center gap-2 rounded-xl border border-accent bg-surface-raised p-6 text-center"
			>
				<Trophy class="size-8 text-accent" aria-hidden="true" />
				<p class="font-semibold">Semua tahap lolos</p>
				<p class="text-sm text-fg-muted">Kamu sudah menamatkan Ranked sampai tahap Raja.</p>
			</div>
		{/if}

		<div class="flex flex-col gap-2">
			<h2 class="font-semibold">Tahap</h2>
			<ol class="overflow-hidden rounded-xl border border-border bg-surface-raised">
				{#each view.stages as stage (stage.stage)}
					<li
						class="flex min-h-14 items-center gap-3 border-t border-border px-4 py-2.5 first:border-t-0 {stage.state ===
						'locked'
							? 'text-fg-muted'
							: ''}"
					>
						<LevelIcon band={stage.start} class="size-5 shrink-0" />
						<span class="min-w-0 flex-1">
							<span class="block text-sm font-medium">{stage.name}</span>
							<span class="block text-xs text-fg-muted tabular-nums">
								{stage.start} → {stage.target}
							</span>
						</span>
						{#if stage.state === 'passed'}
							<span class="flex items-center gap-1 text-sm font-medium text-accent">
								<Check class="size-4" aria-hidden="true" />
								Lolos
							</span>
						{:else if stage.state === 'active'}
							<span class="text-sm font-medium">Berjalan</span>
						{:else if stage.state === 'available'}
							<span class="text-sm text-fg-muted">Terbuka</span>
						{:else}
							<span class="flex items-center gap-1 text-sm">
								<Lock class="size-4" aria-hidden="true" />
								<span class="sr-only">Terkunci</span>
							</span>
						{/if}
					</li>
				{/each}
			</ol>
		</div>

		<a
			href={resolve('/main/ranked/riwayat')}
			class="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 transition-colors hover:bg-surface active:bg-surface"
		>
			<History class="size-5 shrink-0 text-fg-muted" aria-hidden="true" />
			<span class="min-w-0 flex-1 font-medium">Riwayat game</span>
			<ChevronRight class="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
		</a>
	{/if}
</section>
