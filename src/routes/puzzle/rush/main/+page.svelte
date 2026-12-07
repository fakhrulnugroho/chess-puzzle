<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		Check,
		ExternalLink,
		Flag,
		LoaderCircle,
		Play,
		RefreshCw,
		TriangleAlert,
		X
	} from '@lucide/svelte';
	import { puzzleRushApi } from '#lib/api/client.ts';
	import { errorMessage } from '#lib/api/puzzle.ts';
	import {
		isRushMode,
		type RecordRushRunRequest,
		type RushMode,
		type RushPuzzle
	} from '#lib/api/puzzle-rush.ts';
	import { formatClock, LOW_TIME_MS } from '#lib/chess/clock.ts';
	import { formatDuration } from '#lib/practice/flow.ts';
	import { browserStorage, RushRunSender, type SenderState } from '#lib/rush/outbox.ts';
	import {
		END_REASON_TEXT,
		MAX_STRIKES,
		RUSH_MODES,
		createRun,
		currentPuzzle,
		endReason,
		finalizeRun,
		lichessPuzzleUrl,
		newClientRunId,
		recordAttempt,
		remainingMs,
		runScore,
		runStrikes,
		skipPuzzle,
		type RushAttempt,
		type RushEndReason,
		type RushRunState
	} from '#lib/rush/rules.ts';
	import { loadRun, storeRun } from '#lib/rush/saved.ts';
	import { crossedLowTime, VIBRATION } from '#lib/sound.ts';
	import { feedback as sound } from '#lib/sound.svelte.ts';
	import RushBoard from '#lib/components/RushBoard.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';

	/** `saving`: belum tersimpan; `empty`: tidak ada puzzle yang dijawab, tidak ada yang disimpan. */
	type SaveStatus = 'saving' | 'saved' | 'rejected' | 'empty';

	type Finished = {
		reason: RushEndReason;
		mode: RushMode;
		attempts: RushAttempt[];
		puzzles: RushPuzzle[];
		durationMs: number;
		request: RecordRushRunRequest | null;
	};

	type Phase =
		| { kind: 'checking' }
		/** Query `?mode=` tidak dikenal. */
		| { kind: 'invalid' }
		/** Ada run berjalan untuk mode lain. */
		| { kind: 'conflict'; saved: RushRunState }
		| { kind: 'ready' }
		| { kind: 'starting' }
		| { kind: 'error'; message: string }
		| { kind: 'playing' }
		| { kind: 'finished'; result: Finished };

	/** Jeda sebelum puzzle berikutnya tampil, agar hasil puzzle sempat terlihat. */
	const NEXT_DELAY_SOLVED_MS = 300;
	const NEXT_DELAY_FAILED_MS = 1200;
	const TICK_MS = 100;

	let mode = $state<RushMode | null>(null);
	let phase = $state.raw<Phase>({ kind: 'checking' });
	let run = $state.raw<RushRunState | null>(null);
	/** Puzzle di papan; tertinggal dari `run` selama jeda sesudah puzzle dijawab. */
	let shown = $state.raw<RushPuzzle | null>(null);
	/** Jam dinding untuk jam blitz; diperbarui tiap `TICK_MS` selama run berjalan. */
	let now = $state(Date.now());
	let confirmQuit = $state(false);
	/** Run sudah berakhir; papan masih tampil sebentar sebelum layar hasil. */
	let ending = $state(false);
	let sending = $state.raw<SenderState>({ pending: 0, retrying: false });
	/**
	 * Hasil penyimpanan per `client_run_id`, dengan id run tersimpan. Disimpan terpisah dari layar
	 * hasil karena penyimpanan bisa selesai sebelum layar itu tampil.
	 */
	const saves = new SvelteMap<string, { save: 'saved' | 'rejected'; runId: number | null }>();

	// Bukan $state: objek pembantu yang tidak tampil di UI.
	let sender: RushRunSender | null = null;
	let nextTimer: ReturnType<typeof setTimeout> | undefined;
	let ladderController: AbortController | null = null;

	const info = $derived(mode ? RUSH_MODES[mode] : null);
	const remaining = $derived(run ? remainingMs(run, now) : null);
	const score = $derived(run ? runScore(run) : 0);
	const strikes = $derived(run ? runStrikes(run) : 0);
	const focusMode = $derived(phase.kind === 'playing' || phase.kind === 'starting');

	useShellChrome(() => ({ header: topBar, nav: !focusMode }));

	// Dibuat sebelum effect pembaca query, karena memulihkan run bisa langsung menyimpan hasil.
	// Penyimpan hasil run; sekalian menyimpan sisa run yang belum tersimpan dari kunjungan lalu.
	$effect(() => {
		const instance = new RushRunSender({
			send: (request) => puzzleRushApi.recordRun(request),
			storage: browserStorage(),
			onSaved: (request, saved) =>
				saves.set(request.client_run_id, { save: 'saved', runId: saved.id }),
			onRejected: (request) => saves.set(request.client_run_id, { save: 'rejected', runId: null }),
			onChange: (state) => (sending = state)
		});
		sender = instance;
		sending = instance.state;
		void instance.flush();
		return () => {
			instance.dispose();
			sender = null;
		};
	});

	// Query dibaca di browser saja: url.searchParams tidak boleh diakses saat prerender.
	$effect(() => {
		const param = page.url.searchParams.get('mode');
		untrack(() => open(isRushMode(param) ? param : null));
	});

	// Jam blitz berjalan menurut jam dinding, termasuk saat aplikasi ditinggal.
	$effect(() => {
		if (phase.kind !== 'playing' || !run || remainingMs(run, Date.now()) === null) return;
		const interval = setInterval(tick, TICK_MS);
		return () => clearInterval(interval);
	});

	onDestroy(() => {
		clearTimeout(nextTimer);
		ladderController?.abort();
	});

	function tick() {
		if (!run || ending) return;
		const previous = remainingMs(run, now);
		now = Date.now();
		const next = remainingMs(run, now);
		if (previous !== null && next !== null && crossedLowTime(previous, next)) {
			sound.play('low-time');
			sound.vibrate(VIBRATION.lowTime);
		}
		if (endReason(run, now) === 'time') finish('time');
	}

	/** Langkah pertama saat halaman dibuka untuk `target`: lanjutkan, pulihkan, atau siap mulai. */
	function open(target: RushMode | null) {
		reset();
		mode = target;
		if (!target) {
			phase = { kind: 'invalid' };
			return;
		}
		const saved = loadRun();
		if (!saved) {
			phase = { kind: 'ready' };
			return;
		}
		const reason = endReason(saved, Date.now());
		if (saved.mode !== target) {
			if (reason) {
				// Run mode lain sudah selesai selama ditinggal: simpan tanpa mengganggu.
				close(saved, reason);
				phase = { kind: 'ready' };
			} else {
				phase = { kind: 'conflict', saved };
			}
			return;
		}
		run = saved;
		now = Date.now();
		if (reason) {
			finish(reason);
			return;
		}
		shown = currentPuzzle(saved);
		phase = { kind: 'playing' };
	}

	function reset() {
		clearTimeout(nextTimer);
		nextTimer = undefined;
		ladderController?.abort();
		ladderController = null;
		run = null;
		shown = null;
		confirmQuit = false;
		ending = false;
	}

	async function start() {
		if (!mode) return;
		const target = mode;
		reset();
		phase = { kind: 'starting' };
		const controller = new AbortController();
		ladderController = controller;
		try {
			const ladder = await puzzleRushApi.getLadder({ mode: target });
			if (controller.signal.aborted) return;
			if (ladder.puzzles.length === 0) {
				phase = { kind: 'error', message: 'Belum ada puzzle untuk mode ini.' };
				return;
			}
			const fresh = createRun(ladder, newClientRunId(crypto), Date.now());
			storeRun(fresh);
			run = fresh;
			now = Date.now();
			shown = currentPuzzle(fresh);
			phase = { kind: 'playing' };
		} catch (err) {
			if (controller.signal.aborted) return;
			phase = { kind: 'error', message: errorMessage(err) };
		} finally {
			if (ladderController === controller) ladderController = null;
		}
	}

	function handleResult(solved: boolean, durationMs: number) {
		if (!run || ending || phase.kind !== 'playing') return;
		const at = Date.now();
		// Waktu blitz bisa habis saat puzzle masih dimainkan; jawaban sesudahnya tidak dihitung.
		if (endReason(run, at) === 'time') return finish('time');
		run = recordAttempt(run, solved, durationMs, at);
		storeRun(run);
		const reason = endReason(run, at);
		const delay = solved ? NEXT_DELAY_SOLVED_MS : NEXT_DELAY_FAILED_MS;
		if (reason) {
			finish(reason, delay);
			return;
		}
		const next = currentPuzzle(run);
		clearTimeout(nextTimer);
		nextTimer = setTimeout(() => {
			nextTimer = undefined;
			if (phase.kind === 'playing') shown = next;
		}, delay);
	}

	function handleInvalid() {
		if (!run || ending || phase.kind !== 'playing') return;
		run = skipPuzzle(run);
		storeRun(run);
		const reason = endReason(run, Date.now());
		if (reason) finish(reason);
		else shown = currentPuzzle(run);
	}

	/** Masukkan run yang berakhir ke antrean simpan, lalu hapus dari penyimpanan run berjalan. */
	function close(target: RushRunState, reason: RushEndReason): Finished {
		const { endedAt, request } = finalizeRun(target, reason, Date.now());
		// Urutan ini disengaja: bila aplikasi tertutup di antaranya, run disimpan dua kali dengan
		// client_run_id yang sama dan tidak tercatat ganda.
		if (request) sender?.enqueue(request);
		storeRun(null);
		return {
			reason,
			mode: target.mode,
			attempts: target.attempts,
			puzzles: target.puzzles,
			durationMs: endedAt - target.startedAt,
			request
		};
	}

	/** Akhiri run yang sedang dimainkan; layar hasil tampil sesudah `delay`. */
	function finish(reason: RushEndReason, delay = 0) {
		if (!run || ending) return;
		const result = close(run, reason);
		ending = true;
		confirmQuit = false;
		clearTimeout(nextTimer);
		sound.vibrate(VIBRATION.end);
		const show = () => {
			nextTimer = undefined;
			run = null;
			shown = null;
			ending = false;
			phase = { kind: 'finished', result };
		};
		// Papan, skor, dan jam tetap tampil sebentar dengan hasil puzzle terakhir.
		if (delay > 0) nextTimer = setTimeout(show, delay);
		else show();
	}

	function saveStatus(result: Finished): { save: SaveStatus; runId: number | null } {
		if (!result.request) return { save: 'empty', runId: null };
		return saves.get(result.request.client_run_id) ?? { save: 'saving', runId: null };
	}

	/** Akhiri run mode lain dari layar konflik, lalu siap memulai run mode ini. */
	function endOther(saved: RushRunState) {
		close(saved, endReason(saved, Date.now()) ?? 'quit');
		phase = { kind: 'ready' };
	}

	function ratingOf(result: Finished, puzzleId: string): number | null {
		return result.puzzles.find((puzzle) => puzzle.id === puzzleId)?.rating ?? null;
	}

	const primary =
		'flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80 disabled:opacity-60';
	const secondary =
		'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised px-4 text-sm font-medium transition-opacity active:opacity-80 disabled:opacity-60';
</script>

<svelte:head>
	<title>Puzzle Rush · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar
		title={info ? `Puzzle Rush ${info.label}` : 'Puzzle Rush'}
		eyebrow="Puzzle Rush"
		back="/puzzle/rush"
		backLabel="Pilih mode"
	/>
{/snippet}

<!-- Skor, strike, dan jam di atas papan; tinggi min-h-11 masuk ke `reserve` RushBoard. -->
{#snippet scoreBar()}
	<div class="flex min-h-11 items-center justify-between gap-3">
		<p class="flex items-baseline gap-1.5">
			<span class="text-2xl leading-none font-bold tabular-nums">{score}</span>
			<span class="text-sm text-fg-muted">benar</span>
		</p>
		<ul class="flex items-center gap-1" aria-label="Salah {strikes} dari {MAX_STRIKES}">
			{#each { length: MAX_STRIKES }, index (index)}
				<li
					class={[
						'flex size-6 items-center justify-center rounded-full border',
						index < strikes
							? 'border-judgment-blunder bg-judgment-blunder text-judgment-fg'
							: 'border-border text-fg-muted'
					]}
				>
					<X class="size-3.5" aria-hidden="true" />
				</li>
			{/each}
		</ul>
		{#if remaining !== null}
			<span
				role="timer"
				aria-label="Sisa waktu"
				class={[
					'min-w-22 rounded-lg border px-3 py-0.5 text-right text-2xl leading-9 font-semibold tabular-nums',
					remaining < LOW_TIME_MS
						? 'animate-pulse border-accent bg-accent text-accent-fg'
						: 'border-border bg-surface-raised'
				]}
			>
				{formatClock(remaining)}
			</span>
		{:else}
			<span class="min-w-22 text-right text-sm text-fg-muted tabular-nums">
				Puzzle {(run?.attempts.length ?? 0) + 1}
			</span>
		{/if}
	</div>
{/snippet}

{#if phase.kind === 'checking'}
	<p class="flex items-center gap-2 text-fg-muted" aria-live="polite">
		<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
		<span>Memuat…</span>
	</p>
{:else if phase.kind === 'invalid'}
	<section class="flex flex-col gap-4 rounded-xl border border-border bg-surface-raised p-4">
		<p>Mode Puzzle Rush tidak dikenal. Pilih mode dari daftar.</p>
		<a href={resolve('/puzzle/rush')} class={primary}>Pilih mode</a>
	</section>
{:else if phase.kind === 'conflict'}
	{@const saved = phase.saved}
	{@const other = RUSH_MODES[saved.mode]}
	<section class="flex flex-col gap-4">
		<div class="rounded-xl border border-accent bg-surface-raised p-4">
			<p class="text-sm text-fg-muted">Run berjalan · {other.label}</p>
			<p class="mt-1 font-semibold">
				{runScore(saved)} benar · {runStrikes(saved)} salah
			</p>
			<p class="mt-2 text-sm text-fg-muted">
				Selesaikan run itu dulu, atau akhiri dan simpan hasilnya untuk memulai {info?.label}.
			</p>
		</div>
		<div class="flex flex-col gap-2">
			<a
				href="{resolve('/puzzle/rush/main')}?mode={saved.mode}"
				class={primary}
				data-sveltekit-replacestate
			>
				<Play class="size-4" aria-hidden="true" />
				Lanjutkan run {other.label}
			</a>
			<button type="button" class={secondary} onclick={() => endOther(saved)}>
				<Flag class="size-4" aria-hidden="true" />
				Akhiri lalu mulai {info?.label}
			</button>
		</div>
	</section>
{:else if phase.kind === 'ready' || phase.kind === 'error'}
	<section class="flex flex-col gap-4">
		<div class="rounded-xl border border-border bg-surface-raised p-4">
			<h2 class="text-lg font-bold">{info?.label}</h2>
			<p class="mt-1 text-fg-muted">{info?.description}</p>
			<ul class="mt-3 flex list-disc flex-col gap-1 ps-5 text-sm text-fg-muted">
				<li>Puzzle makin sulit seiring run berjalan.</li>
				<li>Satu langkah salah menggagalkan puzzle itu.</li>
				<li>Run berakhir setelah salah {MAX_STRIKES} kali.</li>
				{#if info?.timeLimitMs}
					<li>Jam terus berjalan walau aplikasi ditinggal.</li>
				{/if}
			</ul>
		</div>
		{#if phase.kind === 'error'}
			<p role="alert" class="text-sm">{phase.message}</p>
		{/if}
		<button type="button" class={primary} onclick={start}>
			{#if phase.kind === 'error'}
				<RefreshCw class="size-4" aria-hidden="true" />
				Coba lagi
			{:else}
				<Play class="size-4" aria-hidden="true" />
				Mulai
			{/if}
		</button>
	</section>
{:else if phase.kind === 'starting'}
	<p class="flex items-center gap-2 text-fg-muted" aria-live="polite">
		<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
		<span>Menyiapkan puzzle…</span>
	</p>
{:else if phase.kind === 'playing'}
	<section class="flex flex-1 flex-col gap-3">
		{#if shown}
			<RushBoard
				puzzle={shown}
				active={!ending}
				above={scoreBar}
				reserve="3.25rem"
				onresult={handleResult}
				oninvalid={handleInvalid}
			/>
		{/if}

		{#if confirmQuit}
			<div class="flex flex-col gap-2 rounded-xl border border-border bg-surface-raised p-3">
				<p class="text-sm">Akhiri run sekarang? Hasil sejauh ini tetap disimpan.</p>
				<div class="grid grid-cols-2 gap-2">
					<button type="button" class={secondary} onclick={() => (confirmQuit = false)}>
						Lanjut main
					</button>
					<button type="button" class={primary} onclick={() => finish('quit')}>Akhiri</button>
				</div>
			</div>
		{:else}
			<button
				type="button"
				class={secondary}
				disabled={ending}
				onclick={() => (confirmQuit = true)}
			>
				<Flag class="size-4" aria-hidden="true" />
				Akhiri run
			</button>
		{/if}
	</section>
{:else if phase.kind === 'finished'}
	{@const result = phase.result}
	{@const solved = result.attempts.filter((attempt) => attempt.solved).length}
	{@const status = saveStatus(result)}
	<section class="flex flex-col gap-6">
		<div
			class="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface-raised p-5"
		>
			<p class="text-sm text-fg-muted">{END_REASON_TEXT[result.reason]}</p>
			<p class="text-5xl font-bold tabular-nums">{solved}</p>
			<p class="text-sm text-fg-muted">
				puzzle benar · {result.attempts.length - solved} salah · {formatDuration(result.durationMs)}
			</p>
		</div>

		<p class="flex items-center gap-2 text-sm text-fg-muted" aria-live="polite">
			{#if status.save === 'saving'}
				{#if sending.retrying}
					<TriangleAlert class="size-4 shrink-0" aria-hidden="true" />
					Hasil belum tersimpan. Disimpan ulang otomatis.
				{:else}
					<LoaderCircle class="size-4 shrink-0 animate-spin" aria-hidden="true" />
					Menyimpan hasil…
				{/if}
			{:else if status.save === 'saved'}
				<Check class="size-4 shrink-0 text-accent" aria-hidden="true" />
				Hasil tersimpan.
			{:else if status.save === 'rejected'}
				<TriangleAlert class="size-4 shrink-0" aria-hidden="true" />
				Hasil tidak sah dan tidak disimpan.
			{:else}
				Belum ada puzzle yang dijawab, jadi run ini tidak disimpan.
			{/if}
		</p>

		{#if status.runId !== null}
			<a href="{resolve('/puzzle/rush/run')}?id={status.runId}" class={secondary}>
				Lihat detail run
			</a>
		{/if}

		<div class="grid grid-cols-2 gap-2">
			<a href={resolve('/puzzle/rush')} class={secondary}>Pilih mode</a>
			<button type="button" class={primary} onclick={start}>
				<RefreshCw class="size-4" aria-hidden="true" />
				Main lagi
			</button>
		</div>

		{#if result.attempts.length > 0}
			<div class="flex flex-col gap-2">
				<h2 class="font-semibold">Puzzle di run ini</h2>
				<ol class="overflow-hidden rounded-xl border border-border bg-surface-raised">
					{#each result.attempts as attempt, index (index)}
						{@const url = lichessPuzzleUrl(attempt.puzzle_id)}
						{@const rating = ratingOf(result, attempt.puzzle_id)}
						<li
							class="flex min-h-11 items-center gap-3 border-t border-border px-4 py-2 first:border-t-0"
						>
							<span class="w-6 text-sm text-fg-muted tabular-nums">{index + 1}</span>
							{#if attempt.solved}
								<Check class="size-4 shrink-0 text-accent" aria-label="Benar" />
							{:else}
								<X class="size-4 shrink-0 text-judgment-blunder" aria-label="Salah" />
							{/if}
							<span class="flex-1 text-sm tabular-nums">
								{rating ? `Rating ${rating}` : attempt.puzzle_id}
							</span>
							<span class="text-sm text-fg-muted tabular-nums">
								{formatDuration(attempt.duration_ms)}
							</span>
							{#if url}
								<!-- eslint-disable svelte/no-navigation-without-resolve -- tautan eksternal ke Lichess -->
								<a
									href={url}
									target="_blank"
									rel="noopener noreferrer"
									aria-label="Buka puzzle {index + 1} di Lichess"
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
{/if}
