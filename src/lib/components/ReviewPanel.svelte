<script lang="ts">
	import { onMount } from 'svelte';
	import type { Color } from 'chessground/types';
	import { LoaderCircle, RefreshCw, ScanSearch } from '@lucide/svelte';
	import { rankedApi } from '#lib/api/client.ts';
	import type { GameAnalysis } from '#lib/api/ranked.ts';
	import {
		ANALYSIS_VERSION,
		gameMetrics,
		JUDGMENT_COLOR_VAR,
		JUDGMENT_LABEL,
		type Judgment
	} from '#lib/analysis/metrics.ts';
	import { analyzeGame, ANALYSIS_NODES, AnalysisAbortedError } from '#lib/engine/analyzer.ts';
	import { createStockfishWorker, ENGINE_NAME } from '#lib/engine/worker.ts';
	import { rankedErrorMessage } from '#lib/ranked/flow.ts';

	type Props = {
		challengeId: number;
		gameNumber: number;
		/** Langkah game (UCI dari posisi awal); tanpa langkah tidak ada yang dianalisis. */
		moves: readonly string[];
		playerColor: Color;
		/** Analisis yang sudah tersimpan, bila ada. */
		analysis?: GameAnalysis;
		/** Mulai menganalisis begitu panel tampil, bila belum ada analisis. */
		autoStart?: boolean;
		/** Satu baris ringkas, tanpa label dan catatan engine. */
		compact?: boolean;
		/** Dipanggil sesudah analisis selesai dan tersimpan. */
		onanalyzed?: (analysis: GameAnalysis) => void;
	};

	let {
		challengeId,
		gameNumber,
		moves,
		playerColor,
		analysis,
		autoStart = false,
		compact = false,
		onanalyzed
	}: Props = $props();

	type Status =
		| { kind: 'idle' }
		| { kind: 'running'; done: number; total: number }
		| { kind: 'error'; message: string };

	// Nilai awal dari props; sesudahnya panel sendiri yang memegang hasilnya.
	// svelte-ignore state_referenced_locally
	let result = $state.raw(analysis);
	let status = $state.raw<Status>({ kind: 'idle' });
	let controller: AbortController | null = null;

	const metrics = $derived(result ? gameMetrics(result.evals, playerColor) : null);
	const counts = $derived(
		metrics
			? ([
					['blunder', metrics.blunders],
					['mistake', metrics.mistakes],
					['inaccuracy', metrics.inaccuracies]
				] as [Judgment, number][])
			: []
	);

	onMount(() => {
		if (autoStart && !result && moves.length > 0) void run();
		return () => controller?.abort();
	});

	async function run() {
		controller?.abort();
		const current = new AbortController();
		controller = current;
		status = { kind: 'running', done: 0, total: moves.length + 1 };
		try {
			const { evals, best } = await analyzeGame(createStockfishWorker, moves, {
				signal: current.signal,
				onProgress: (done, total) => {
					if (!current.signal.aborted) status = { kind: 'running', done, total };
				}
			});
			const built: GameAnalysis = {
				version: ANALYSIS_VERSION,
				engine: ENGINE_NAME,
				nodes: ANALYSIS_NODES,
				evals,
				best,
				analyzed_at: new Date().toISOString()
			};
			const saved = await rankedApi.saveAnalysis(challengeId, gameNumber, built);
			if (current.signal.aborted) return;
			result = saved.game.analysis ?? built;
			status = { kind: 'idle' };
			onanalyzed?.(result);
		} catch (error) {
			if (error instanceof AnalysisAbortedError || current.signal.aborted) return;
			status = { kind: 'error', message: rankedErrorMessage(error) };
		}
	}

	const button =
		'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface text-sm font-semibold transition-opacity active:opacity-80';
</script>

{#if moves.length > 0}
	<section
		aria-label="Review Stockfish"
		class="flex flex-col gap-2 rounded-xl border border-border bg-surface-raised {compact
			? 'px-3 py-2'
			: 'p-4'}"
	>
		{#if metrics}
			<div class="flex items-center justify-between gap-3 text-sm">
				<p class="font-semibold tabular-nums">
					Akurasi
					{metrics.accuracy === null
						? '–'
						: `${metrics.accuracy.toLocaleString('id-ID', { minimumFractionDigits: 1 })}%`}
				</p>
				<ul class="flex items-center gap-3 tabular-nums">
					{#each counts as [judgment, count] (judgment)}
						<li class="flex items-center gap-1" title={JUDGMENT_LABEL[judgment]}>
							<span
								class="size-2.5 rounded-full"
								style:background="var({JUDGMENT_COLOR_VAR[judgment]})"
								aria-hidden="true"
							></span>
							<span class="font-medium">{count}</span>
							<span class={compact ? 'sr-only' : 'text-fg-muted'}>{JUDGMENT_LABEL[judgment]}</span>
						</li>
					{/each}
				</ul>
			</div>
			{#if !compact && result}
				<p class="text-xs text-fg-muted">
					Dianalisis {result.engine}, {Math.round(result.nodes / 1000)}k node per posisi.
				</p>
			{/if}
		{:else if status.kind === 'running'}
			<p class="flex items-center gap-2 text-sm text-fg-muted" role="status">
				<LoaderCircle class="size-4 shrink-0 animate-spin" aria-hidden="true" />
				<span class="tabular-nums">Menganalisis… {status.done}/{status.total}</span>
			</p>
			<div class="h-1 overflow-hidden rounded-full bg-surface" aria-hidden="true">
				<div
					class="h-full bg-accent transition-[width]"
					style:width="{(status.done / status.total) * 100}%"
				></div>
			</div>
		{:else if status.kind === 'error'}
			<div role="alert" class="flex flex-col gap-2">
				<p class="text-sm">{status.message}</p>
				<button type="button" onclick={() => void run()} class={button}>
					<RefreshCw class="size-4" aria-hidden="true" />
					Coba lagi
				</button>
			</div>
		{:else}
			<button type="button" onclick={() => void run()} class={button}>
				<ScanSearch class="size-4" aria-hidden="true" />
				Analisis partai
			</button>
		{/if}
	</section>
{/if}
