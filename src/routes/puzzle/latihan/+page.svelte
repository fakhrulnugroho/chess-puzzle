<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		ArrowLeft,
		ChartColumn,
		ChevronRight,
		Flag,
		LoaderCircle,
		LogOut,
		Play,
		RefreshCw,
		SkipForward
	} from '@lucide/svelte';
	import { practiceApi, puzzleApi } from '#lib/api/client.ts';
	import {
		runSessionRef,
		type AnswerPuzzleRequest,
		type PracticeRun,
		type PracticeRunPuzzle,
		type PracticeRunSummary
	} from '#lib/api/practice.ts';
	import {
		errorMessage,
		formatSessionRef,
		humanizeSlug,
		parseSessionRef,
		type PracticeSessionRef,
		type Puzzle
	} from '#lib/api/puzzle.ts';
	import { bandShortName } from '#lib/puzzle/band.ts';
	import {
		decideStart,
		formatAccuracy,
		formatDuration,
		isSameSession,
		missingPuzzleResult,
		nextPending,
		runProgress
	} from '#lib/practice/flow.ts';
	import { PuzzleLoader, runPuzzleSource } from '#lib/practice/loader.ts';
	import { ResultConflictError, RunActiveError, RunNotRunningError } from '#lib/practice/local.ts';
	import { DataNotFoundError } from '#lib/puzzle/local.ts';
	import PuzzlePlayer from '#lib/components/PuzzlePlayer.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';

	/** `session`: sesi tidak ada, user perlu memilih ulang; `request`: gagal memuat. */
	type LoadError = { kind: 'session' | 'request'; message: string };

	type Phase =
		| { kind: 'loading' }
		| { kind: 'error'; error: LoadError }
		/** Ada run berjalan untuk sesi lain. */
		| { kind: 'conflict'; active: PracticeRun }
		| { kind: 'playing' }
		/** Puzzle terakhir sudah dijawab; menunggu semua hasil terkirim. */
		| { kind: 'finishing' }
		| { kind: 'finished' };

	const SESSION_NOT_FOUND = 'Sesi tidak ditemukan. Pilih sesi lain dari daftar.';

	let ref = $state.raw<PracticeSessionRef | null>(null);
	let phase = $state.raw<Phase>({ kind: 'loading' });
	/** Naik saat user menekan "Coba lagi" atau mengulang sesi; memicu $effect pemuat. */
	let attempt = $state(0);
	let run = $state.raw<PracticeRun | null>(null);
	/** Summary terbaru: dari run, hasil penyimpanan jawaban, atau baca ulang run. */
	let summary = $state.raw<PracticeRunSummary | null>(null);
	/** Posisi yang sudah dijawab di halaman ini, termasuk yang sedang disimpan. */
	const answered = new SvelteSet<number>();
	let current = $state.raw<PracticeRunPuzzle | null>(null);
	let puzzle = $state.raw<Puzzle | null>(null);
	let puzzleError = $state<string | null>(null);
	/** Naik saat user menekan "Coba lagi" setelah isi puzzle gagal dimuat. */
	let puzzleAttempt = $state(0);
	/** Jawaban terakhir gagal disimpan di perangkat; puzzle-nya akan dimainkan lagi. */
	let saveError = $state<string | null>(null);
	/** Tombol pilihan konflik atau tinggalkan sedang diproses. */
	let busy = $state(false);
	let actionError = $state<string | null>(null);
	let confirmAbandon = $state(false);
	/** Jumlah sesi koleksi ini, untuk tombol "Sesi berikutnya"; `null` bila belum/tidak termuat. */
	let sessionCount = $state<number | null>(null);

	// Bukan $state: objek pembantu per run, tidak tampil di UI.
	/** Antrean simpan jawaban run ini, agar jawaban tersimpan berurutan. */
	let writer: { chain: Promise<void>; disposed: boolean } | null = null;
	let loader: PuzzleLoader | null = null;
	/** Membatalkan aksi "tinggalkan lalu mulai" yang berjalan saat sesi diganti atau halaman dilepas. */
	let actionController: AbortController | null = null;

	const total = $derived(run?.puzzles.length ?? 0);
	const title = $derived(ref ? humanizeSlug(ref.collection) : 'Sesi latihan');
	const caption = $derived.by(() => {
		if (!ref) return undefined;
		const session = sessionCount ? `Sesi ${ref.number} dari ${sessionCount}` : `Sesi ${ref.number}`;
		if (!run || !current) return session;
		return `${session} · Puzzle ${current.position} dari ${total}`;
	});
	/** Koleksi dan band sesi, untuk eyebrow di luar layar bermain. */
	const titleWithBand = $derived(ref ? `${title} · ${bandShortName(ref.band)}` : title);
	/**
	 * Judul TopBar per fase; saat bermain berisi koleksi dan posisi puzzle. Band hanya disebut di
	 * luar layar bermain: saat bermain, rating puzzle sudah tampil di bawah papan.
	 */
	const heading = $derived.by(() => {
		if (phase.kind === 'conflict')
			return { title: 'Ada latihan yang belum selesai', eyebrow: titleWithBand };
		if (phase.kind === 'finishing') return { title: 'Menyimpan hasil…', eyebrow: titleWithBand };
		if (phase.kind === 'finished' && run) {
			const ended = run.status === 'abandoned' ? 'dihentikan' : 'selesai';
			return {
				title: `Latihan sesi ${run.session_number} ${ended}`,
				eyebrow: `${humanizeSlug(run.collection)} · ${bandShortName(run.band)}`
			};
		}
		return { title, eyebrow: caption };
	});
	/** Layar bermain (PuzzlePlayer): bottom nav disembunyikan agar papan dan kontrol muat. */
	const focusMode = $derived(
		phase.kind !== 'conflict' && phase.kind !== 'finishing' && !(phase.kind === 'finished' && run)
	);

	useShellChrome(() => ({ header: topBar, nav: !focusMode }));

	const isLast = $derived(
		run && current
			? nextPending(run.puzzles, current.position, withPosition(current)) === null
			: false
	);
	const nextRef = $derived<PracticeSessionRef | null>(
		ref && sessionCount && ref.number < sessionCount ? { ...ref, number: ref.number + 1 } : null
	);
	const playerLoading = $derived(
		phase.kind === 'loading' || (phase.kind === 'playing' && !puzzle && !puzzleError)
	);
	const playerError = $derived(
		phase.kind === 'error' ? phase.error.message : phase.kind === 'playing' ? puzzleError : null
	);

	/** Posisi yang sudah dijawab ditambah `puzzle`, untuk mencari puzzle sesudahnya. */
	function withPosition(puzzle: PracticeRunPuzzle): Set<number> {
		return new Set([...answered, puzzle.position]);
	}

	// Query dibaca di browser saja: url.searchParams tidak boleh diakses saat prerender.
	$effect(() => {
		ref = parseSessionRef(page.url.searchParams.get('sesi'));
	});

	$effect(() => {
		void attempt;
		const target = ref;
		const controller = new AbortController();
		untrack(() => {
			reset();
			if (!target) {
				phase = { kind: 'error', error: { kind: 'session', message: SESSION_NOT_FOUND } };
				return;
			}
			void open(target, controller.signal);
		});
		return () => controller.abort();
	});

	// Jumlah sesi koleksi untuk caption dan "Sesi berikutnya"; gagal dimuat tidak mengganggu latihan.
	$effect(() => {
		const target = ref;
		sessionCount = null;
		if (!target) return;
		const controller = new AbortController();
		puzzleApi
			.getSessionCatalog(target.band, { signal: controller.signal })
			.then((catalog) => {
				if (controller.signal.aborted) return;
				const collection = catalog.collections.find(
					(item) => item.collection === target.collection
				);
				if (collection) sessionCount = Math.max(0, ...collection.sessions.map((s) => s.number));
			})
			.catch(() => {});
		return () => controller.abort();
	});

	// Isi puzzle yang sedang dimainkan, lalu ambil lebih dulu puzzle berikutnya.
	$effect(() => {
		void puzzleAttempt;
		const target = current;
		const activeLoader = loader;
		puzzle = null;
		puzzleError = null;
		if (!target || !activeLoader) return;
		let cancelled = false;
		activeLoader
			.load(target.puzzle_id)
			.then((loaded) => {
				if (cancelled) return;
				if (loaded === null) {
					// Puzzle hilang setelah dataset dibangun ulang: catat dilewati lalu lanjut.
					recordResult(missingPuzzleResult());
					advance();
					return;
				}
				puzzle = loaded;
				const upcoming = run
					? nextPending(run.puzzles, target.position, withPosition(target))
					: null;
				if (upcoming) activeLoader.prefetch(upcoming.puzzle_id);
			})
			.catch((err: unknown) => {
				if (cancelled) return;
				puzzleError = errorMessage(err, 'Puzzle tidak ditemukan.');
			});
		return () => {
			cancelled = true;
		};
	});

	onDestroy(disposeRun);
	onDestroy(() => {
		actionController?.abort();
		actionController = null;
	});

	function disposeRun() {
		if (writer) writer.disposed = true;
		loader?.dispose();
		writer = null;
		loader = null;
	}

	function reset() {
		actionController?.abort();
		actionController = null;
		disposeRun();
		phase = { kind: 'loading' };
		run = null;
		summary = null;
		answered.clear();
		current = null;
		saveError = null;
		busy = false;
		actionError = null;
		confirmAbandon = false;
	}

	function failLoad(err: unknown) {
		if (err instanceof DataNotFoundError) {
			phase = { kind: 'error', error: { kind: 'session', message: SESSION_NOT_FOUND } };
		} else {
			phase = { kind: 'error', error: { kind: 'request', message: errorMessage(err) } };
		}
	}

	/** Cek run aktif lalu lanjutkan, tawarkan pilihan, atau mulai run baru untuk `target`. */
	async function open(target: PracticeSessionRef, signal: AbortSignal, startRetries = 1) {
		try {
			const decision = decideStart(await practiceApi.getActive(), target);
			if (signal.aborted) return;
			if (decision.kind === 'conflict') {
				phase = { kind: 'conflict', active: decision.run };
				return;
			}
			if (decision.kind === 'resume') return begin(decision.run);
			try {
				const started = await practiceApi.start(target);
				if (!signal.aborted) begin(started);
			} catch (err) {
				// Run lain mulai di antara cek dan mulai (mis. tab lain): cek ulang sekali.
				if (err instanceof RunActiveError && startRetries > 0 && !signal.aborted) {
					return open(target, signal, startRetries - 1);
				}
				throw err;
			}
		} catch (err) {
			if (!signal.aborted) failLoad(err);
		}
	}

	function begin(started: PracticeRun) {
		disposeRun();
		run = started;
		summary = started.summary;
		answered.clear();
		loader = new PuzzleLoader(runPuzzleSource(started, (id) => puzzleApi.getPuzzle(started, id)));
		writer = { chain: Promise.resolve(), disposed: false };

		if (started.status !== 'running') {
			phase = { kind: 'finished' };
			return;
		}
		current = nextPending(started.puzzles, null, answered);
		if (current) phase = { kind: 'playing' };
		else void finish();
	}

	/**
	 * Baca ulang run setelah penyimpanan ditolak: run diubah di tab lain (selesai, ditinggalkan, atau
	 * puzzle sudah punya hasil lain).
	 */
	async function refreshRun(runId: number) {
		try {
			const fresh = await practiceApi.get(runId);
			if (!run || run.id !== runId) return;
			run = fresh;
			summary = fresh.summary;
			// Run selesai atau ditinggalkan di tempat lain: tampilkan hasil yang tersimpan.
			if (fresh.status !== 'running' && phase.kind === 'playing') {
				current = null;
				phase = { kind: 'finished' };
			}
		} catch {
			// Keadaan di layar tetap dipakai; pemuatan berikutnya membaca ulang dari perangkat.
		}
	}

	/** Simpan hasil puzzle sekarang di perangkat, berurutan sesudah jawaban sebelumnya. */
	function recordResult(result: AnswerPuzzleRequest) {
		const active = writer;
		if (!current || !run || !active) return;
		const runId = run.id;
		const position = current.position;
		answered.add(position);
		active.chain = active.chain.then(async () => {
			if (active.disposed) return;
			try {
				const response = await practiceApi.answer(runId, position, result);
				if (active.disposed) return;
				saveError = null;
				summary = response.summary;
				if (run && run.id === runId) run = { ...run, ...response.run };
			} catch (err) {
				if (active.disposed) return;
				if (err instanceof RunNotRunningError || err instanceof ResultConflictError) {
					return refreshRun(runId);
				}
				// Gagal tersimpan (mis. penyimpanan penuh): puzzle ini dimainkan lagi nanti.
				answered.delete(position);
				saveError = errorMessage(err);
			}
		});
	}

	/** Catat puzzle sebagai dilewati (bila belum ada hasil), lalu pindah ke puzzle berikutnya. */
	function skipAndAdvance(skip: () => void) {
		skip();
		advance();
	}

	function advance() {
		if (!run || !current) return;
		const next = nextPending(run.puzzles, current.position, answered);
		if (next) current = next;
		else void finish();
	}

	/** Tunggu semua hasil terkirim, lalu tampilkan summary dari server. */
	async function finish() {
		const activeRun = run;
		const activeWriter = writer;
		if (!activeRun || !activeWriter) return;
		current = null;
		phase = { kind: 'finishing' };
		await activeWriter.chain;
		if (writer !== activeWriter) return;
		try {
			const fresh = await practiceApi.get(activeRun.id);
			if (writer !== activeWriter) return;
			run = fresh;
			summary = fresh.summary;
		} catch {
			// Summary dari jawaban terakhir yang tersimpan sudah cukup untuk ditampilkan.
		}
		// Ada jawaban yang gagal disimpan: kembali bermain agar puzzle itu bisa dijawab lagi.
		const retry = run ? nextPending(run.puzzles, null, answered) : null;
		if (retry && run?.status === 'running') {
			current = retry;
			phase = { kind: 'playing' };
			return;
		}
		phase = { kind: 'finished' };
	}

	function continueActive(active: PracticeRun) {
		const href = `${resolve('/puzzle/latihan')}?sesi=${encodeURIComponent(formatSessionRef(runSessionRef(active)))}`;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- path dibangun dari resolve() di atas
		void goto(href);
	}

	/** Tinggalkan run sesi lain, lalu mulai sesi ini. */
	async function abandonActiveAndStart(active: PracticeRun) {
		const target = ref;
		if (!target || busy) return;
		busy = true;
		actionError = null;
		const controller = new AbortController();
		actionController = controller;
		try {
			await abandonRun(active.id);
			if (controller.signal.aborted) return;
			phase = { kind: 'loading' };
			await open(target, controller.signal);
		} catch (err) {
			if (controller.signal.aborted) return;
			actionError = errorMessage(err);
		} finally {
			if (actionController === controller) {
				busy = false;
				actionController = null;
			}
		}
	}

	/** `RunNotRunningError` berarti run sudah `completed`, jadi tidak perlu ditinggalkan lagi. */
	async function abandonRun(id: number) {
		try {
			await practiceApi.abandon(id);
		} catch (err) {
			if (!(err instanceof RunNotRunningError)) throw err;
		}
	}

	async function abandonCurrent() {
		if (!run || busy) return;
		busy = true;
		actionError = null;
		try {
			await abandonRun(run.id);
			disposeRun();
			await goto(resolve('/puzzle'));
		} catch (err) {
			actionError = errorMessage(err);
		} finally {
			busy = false;
		}
	}

	function restart() {
		attempt++;
	}
</script>

<svelte:head>
	<title>{ref ? `Sesi ${ref.number} · ` : ''}Sesi latihan · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title={heading.title} eyebrow={heading.eyebrow} back="/puzzle" backLabel="Pilih sesi" />
{/snippet}

{#snippet stat(label: string, value: string, accent = false)}
	<div class="rounded-xl border border-border bg-surface-raised p-4">
		<dt class="text-sm text-fg-muted">{label}</dt>
		<dd class="mt-1 text-2xl font-bold {accent ? 'text-accent' : ''}">{value}</dd>
	</div>
{/snippet}

{#if phase.kind === 'conflict'}
	{@const active = phase.active}
	{@const progress = runProgress(active.summary)}
	<section class="flex flex-col gap-6">
		<div class="rounded-xl border border-border bg-surface-raised p-4">
			<p class="text-sm text-fg-muted">Sedang berjalan</p>
			<p class="mt-1 font-semibold">
				{humanizeSlug(active.collection)} · {bandShortName(active.band)} · Sesi {active.session_number}
			</p>
			<p class="mt-1 text-sm text-fg-muted">
				{progress.answered} dari {progress.total} puzzle sudah dijawab.
			</p>
		</div>
		<p class="-mt-3 text-sm text-fg-muted">
			Hanya satu latihan yang bisa berjalan. Lanjutkan latihan itu, atau hentikan untuk memulai Sesi
			{ref?.number}. Hasil yang sudah tersimpan tetap ada.
		</p>

		{#if actionError}
			<p role="alert" class="text-sm font-medium">{actionError}</p>
		{/if}

		<div class="flex flex-col gap-2">
			<button
				type="button"
				onclick={() => continueActive(active)}
				disabled={busy}
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80 disabled:opacity-60"
			>
				<Play class="size-4" aria-hidden="true" />
				<span>Lanjutkan latihan itu</span>
			</button>
			<button
				type="button"
				onclick={() => abandonActiveAndStart(active)}
				disabled={busy}
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium transition-opacity active:opacity-80 disabled:opacity-60"
			>
				{#if busy}
					<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
				{:else}
					<LogOut class="size-4" aria-hidden="true" />
				{/if}
				<span>Hentikan lalu mulai sesi ini</span>
			</button>
		</div>
	</section>
{:else if phase.kind === 'finishing'}
	<section class="flex flex-col gap-6">
		<p class="flex items-center gap-2 text-fg-muted" aria-live="polite">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			<span>Menyimpan hasil terakhir…</span>
		</p>
	</section>
{:else if phase.kind === 'finished' && run}
	<section class="flex flex-col gap-6">
		{#if summary}
			<dl class="grid grid-cols-2 gap-3">
				{@render stat('Terpecahkan', String(summary.solved), true)}
				{@render stat('Dilewati', String(summary.skipped))}
				{@render stat('Benar percobaan pertama', formatAccuracy(summary.first_try_accuracy))}
				{@render stat('Median per puzzle', formatDuration(summary.median_duration_ms))}
			</dl>
			<p class="-mt-3 text-sm text-fg-muted">
				Dari {summary.total} puzzle{summary.pending > 0 ? `, ${summary.pending} belum dijawab` : ''} ·
				total waktu {formatDuration(summary.total_duration_ms)}.
			</p>

			{#if summary.to_review.length > 0}
				<div class="flex flex-col gap-2">
					<h2 class="text-sm font-semibold">Perlu diulang</h2>
					<ul class="flex flex-wrap gap-2" aria-label="Nomor puzzle yang perlu diulang">
						{#each summary.to_review as position (position)}
							<li
								class="flex min-w-11 items-center justify-center rounded-lg border border-border bg-surface-raised px-2 py-1 text-sm font-medium"
							>
								{position}
							</li>
						{/each}
					</ul>
					<p class="text-xs text-fg-muted">
						Puzzle yang dilewati atau tidak benar di percobaan pertama.
					</p>
				</div>
			{:else if summary.pending === 0}
				<p class="text-sm font-medium text-accent">Semua puzzle benar di percobaan pertama.</p>
			{/if}
		{/if}

		<div class="flex flex-col gap-2">
			{#if nextRef}
				<a
					href="{resolve('/puzzle/latihan')}?sesi={encodeURIComponent(formatSessionRef(nextRef))}"
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<span>Sesi berikutnya ({nextRef.number})</span>
					<ChevronRight class="size-4" aria-hidden="true" />
				</a>
			{:else if sessionCount !== null && ref && isSameSession(run, ref)}
				<p class="text-center text-sm text-fg-muted">Ini sesi terakhir di koleksi ini.</p>
			{/if}
			<a
				href="{resolve('/puzzle/riwayat')}?sesi={encodeURIComponent(
					formatSessionRef(runSessionRef(run))
				)}"
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium transition-opacity active:opacity-80"
			>
				<ChartColumn class="size-4" aria-hidden="true" />
				<span>Lihat riwayat sesi</span>
			</a>
			<div class="grid grid-cols-2 gap-2">
				<button
					type="button"
					onclick={restart}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium transition-opacity active:opacity-80"
				>
					<RefreshCw class="size-4" aria-hidden="true" />
					<span>Latih lagi</span>
				</button>
				<a
					href={resolve('/puzzle')}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium transition-opacity active:opacity-80"
				>
					<ArrowLeft class="size-4" aria-hidden="true" />
					<span>Pilih sesi</span>
				</a>
			</div>
		</div>
	</section>
{:else}
	<PuzzlePlayer {puzzle} loading={playerLoading} error={playerError} onresult={recordResult}>
		{#snippet errorAction()}
			{#if phase.kind === 'error' && phase.error.kind === 'session'}
				<a
					href={resolve('/puzzle')}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<ArrowLeft class="size-4" aria-hidden="true" />
					<span>Pilih sesi</span>
				</a>
			{:else}
				<button
					type="button"
					onclick={() => (phase.kind === 'playing' ? puzzleAttempt++ : attempt++)}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<RefreshCw class="size-4" aria-hidden="true" />
					<span>Coba lagi</span>
				</button>
			{/if}
		{/snippet}

		<!-- Tipe ditulis ulang di sini: ESLint tidak bisa membaca tipe yang diekspor dari berkas .svelte. -->
		{#snippet next({
			solved: puzzleSolved,
			invalid,
			skip
		}: {
			solved: boolean;
			invalid: boolean;
			skip: () => void;
		})}
			<button
				type="button"
				onclick={() => skipAndAdvance(skip)}
				disabled={!puzzle}
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-opacity active:opacity-80 disabled:opacity-40 {puzzleSolved ||
				invalid
					? 'bg-accent text-accent-fg'
					: 'border border-border bg-surface-raised'}"
			>
				{#if (puzzleSolved || invalid) && isLast}
					<Flag class="size-4" aria-hidden="true" />
					<span>Selesai</span>
				{:else}
					<SkipForward class="size-4" aria-hidden="true" />
					<span>
						{puzzleSolved || invalid ? 'Berikutnya' : isLast ? 'Lewati & selesai' : 'Lewati'}
					</span>
				{/if}
			</button>
		{/snippet}
	</PuzzlePlayer>

	{#if phase.kind === 'playing'}
		<div class="mt-2 flex flex-col items-center gap-2 text-sm">
			{#if saveError}
				<p role="alert" class="text-center font-medium">{saveError}</p>
			{/if}

			{#if actionError}
				<p role="alert" class="font-medium">{actionError}</p>
			{/if}

			{#if confirmAbandon}
				<p class="text-center text-fg-muted">
					Hentikan latihan ini? Puzzle yang belum dijawab tidak bisa dilanjutkan.
				</p>
				<div class="grid w-full grid-cols-2 gap-2">
					<button
						type="button"
						onclick={() => (confirmAbandon = false)}
						disabled={busy}
						class="flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface-raised font-medium transition-opacity active:opacity-80 disabled:opacity-60"
					>
						Batal
					</button>
					<button
						type="button"
						onclick={abandonCurrent}
						disabled={busy}
						class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent font-semibold text-accent-fg transition-opacity active:opacity-80 disabled:opacity-60"
					>
						{#if busy}
							<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
						{/if}
						<span>Ya, hentikan</span>
					</button>
				</div>
			{:else}
				<button
					type="button"
					onclick={() => (confirmAbandon = true)}
					class="flex min-h-11 items-center gap-2 rounded-lg px-3 text-fg-muted transition-colors hover:text-fg"
				>
					<LogOut class="size-4" aria-hidden="true" />
					<span>Hentikan latihan</span>
				</button>
			{/if}
		</div>
	{/if}
{/if}
