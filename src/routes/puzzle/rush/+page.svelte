<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		ChevronRight,
		LoaderCircle,
		Play,
		RefreshCw,
		Timer,
		TriangleAlert
	} from '@lucide/svelte';
	import { puzzleRushApi } from '#lib/api/client.ts';
	import { errorMessage } from '#lib/api/puzzle.ts';
	import { RUSH_MODE_IDS, type RushHistory } from '#lib/api/puzzle-rush.ts';
	import { formatClock } from '#lib/chess/clock.ts';
	import { browserStorage, RushRunSender, type SenderState } from '#lib/rush/outbox.ts';
	import {
		RUSH_MODES,
		endReason,
		finalizeRun,
		formatRunDate,
		remainingMs,
		runScore,
		runStrikes,
		type RushRunState
	} from '#lib/rush/rules.ts';
	import { loadRun, storeRun } from '#lib/rush/saved.ts';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';

	type State =
		| { kind: 'loading' }
		| { kind: 'error'; message: string }
		| { kind: 'ready'; history: RushHistory };

	let view = $state.raw<State>({ kind: 'loading' });
	/** Naik saat user menekan "Coba lagi" atau run tertunda tersimpan; memicu $effect pemuat. */
	let attempt = $state(0);
	/** Run yang sedang berjalan di perangkat ini. */
	let running = $state.raw<RushRunState | null>(null);
	let sending = $state.raw<SenderState>({ pending: 0, retrying: false });

	useShellChrome(() => ({ header: topBar }));

	// Simpan run yang belum tersimpan. Run berjalan yang ternyata sudah berakhir selama ditinggal
	// (waktu habis) ditutup di sini juga, agar hasilnya ikut tersimpan.
	$effect(() => {
		const sender = new RushRunSender({
			send: (request) => puzzleRushApi.recordRun(request),
			storage: browserStorage(),
			onSaved: () => attempt++,
			onChange: (state) => (sending = state)
		});
		const saved = loadRun();
		const reason = saved ? endReason(saved, Date.now()) : null;
		if (saved && reason) {
			const { request } = finalizeRun(saved, reason, Date.now());
			if (request) sender.enqueue(request);
			storeRun(null);
			running = null;
		} else {
			running = saved;
		}
		sending = sender.state;
		void sender.flush();
		return () => sender.dispose();
	});

	// Diambil di browser: $effect tidak berjalan saat prerender. `attempt` memicu muat ulang. Data
	// lokal tidak bisa dibatalkan, jadi `signal` hanya menandai hasil yang sudah basi.
	$effect(() => {
		void attempt;
		const controller = new AbortController();
		puzzleRushApi
			.listRuns(20)
			.then((history) => {
				if (controller.signal.aborted) return;
				view = { kind: 'ready', history };
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				view = { kind: 'error', message: errorMessage(err) };
			});
		return () => controller.abort();
	});

	function runningCaption(run: RushRunState): string {
		const parts = [`${runScore(run)} benar`, `${runStrikes(run)} salah`];
		const left = remainingMs(run, Date.now());
		if (left !== null) parts.push(`sisa ${formatClock(left)}`);
		return parts.join(' · ');
	}
</script>

<svelte:head>
	<title>Puzzle Rush · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title="Puzzle Rush" eyebrow="Puzzle" back="/puzzle" backLabel="Puzzle" />
{/snippet}

<section class="flex flex-col gap-6">
	<p class="text-fg-muted">
		Pecahkan puzzle sebanyak mungkin. Puzzle makin sulit, dan salah tiga kali mengakhiri run.
	</p>

	{#if running}
		{@const mode = RUSH_MODES[running.mode]}
		<div class="flex flex-col gap-3 rounded-xl border border-accent bg-surface-raised p-4">
			<div>
				<p class="text-sm text-fg-muted">Run berjalan</p>
				<p class="mt-0.5 font-semibold">{mode.label}</p>
				<p class="mt-0.5 text-sm text-fg-muted tabular-nums">{runningCaption(running)}</p>
			</div>
			<a
				href="{resolve('/puzzle/rush/main')}?mode={running.mode}"
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
			>
				<Play class="size-4" aria-hidden="true" />
				Lanjutkan
			</a>
		</div>
	{/if}

	{#if sending.pending > 0}
		<p class="flex items-center gap-2 text-sm text-fg-muted" aria-live="polite">
			{#if sending.retrying}
				<TriangleAlert class="size-4 shrink-0" aria-hidden="true" />
				{sending.pending} run belum tersimpan. Disimpan ulang otomatis.
			{:else}
				<LoaderCircle class="size-4 shrink-0 animate-spin" aria-hidden="true" />
				Menyimpan {sending.pending} run…
			{/if}
		</p>
	{/if}

	<div class="flex flex-col gap-2">
		<h2 class="font-semibold">Pilih mode</h2>
		<ul class="flex flex-col gap-2">
			{#each RUSH_MODE_IDS as id (id)}
				{@const mode = RUSH_MODES[id]}
				{@const best = view.kind === 'ready' ? view.history.best[id] : null}
				<li>
					<a
						href="{resolve('/puzzle/rush/main')}?mode={id}"
						class="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 transition-colors hover:bg-surface active:bg-surface"
					>
						<Timer class="size-5 shrink-0 text-fg-muted" aria-hidden="true" />
						<span class="min-w-0 flex-1">
							<span class="block font-semibold">{mode.label}</span>
							<span class="block text-sm text-fg-muted">{mode.description}</span>
						</span>
						<span class="flex shrink-0 flex-col items-end">
							<span class="text-xs text-fg-muted">Terbaik</span>
							<span class="text-lg leading-tight font-bold tabular-nums">
								{best ? best.score : '–'}
							</span>
						</span>
						<ChevronRight class="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
					</a>
				</li>
			{/each}
		</ul>
	</div>

	<div class="flex flex-col gap-2">
		<h2 class="font-semibold">Riwayat</h2>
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
		{:else if view.history.runs.length === 0}
			<p class="text-sm text-fg-muted">Belum ada run. Pilih mode di atas untuk mulai.</p>
		{:else}
			<ol class="overflow-hidden rounded-xl border border-border bg-surface-raised">
				{#each view.history.runs as run (run.id)}
					<li class="border-t border-border first:border-t-0">
						<a
							href="{resolve('/puzzle/rush/run')}?id={run.id}"
							class="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface active:bg-surface"
						>
							<span class="min-w-0 flex-1">
								<span class="block text-sm font-medium">{RUSH_MODES[run.mode].label}</span>
								<span class="block text-xs text-fg-muted">{formatRunDate(run.ended_at)}</span>
							</span>
							<span class="text-right">
								<span class="block font-bold tabular-nums">{run.score}</span>
								<span class="block text-xs text-fg-muted tabular-nums">{run.strikes} salah</span>
							</span>
							<ChevronRight class="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
						</a>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</section>
