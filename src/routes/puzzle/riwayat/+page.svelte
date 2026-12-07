<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		ArrowLeft,
		Check,
		ChevronLeft,
		ChevronRight,
		CircleAlert,
		Clock,
		LoaderCircle,
		LogOut,
		Minus,
		Play,
		RefreshCw,
		RotateCcw,
		TriangleAlert,
		TrendingDown,
		TrendingUp,
		X,
		type LucideIcon
	} from '@lucide/svelte';
	import { practiceApi } from '#lib/api/client.ts';
	import type { HistoryRun, PracticeHistory } from '#lib/api/practice.ts';
	import {
		errorMessage,
		formatSessionRef,
		humanizeSlug,
		parseSessionRef,
		type PracticeSessionRef
	} from '#lib/api/puzzle.ts';
	import { bandShortName } from '#lib/puzzle/band.ts';
	import { formatAccuracy, formatDuration } from '#lib/practice/flow.ts';
	import { DataNotFoundError } from '#lib/puzzle/local.ts';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import {
		buildHistoryView,
		formatRunDate,
		formatRunDay,
		HIGHLIGHTS,
		runMarkers,
		runOrdinal,
		runWindow,
		type PuzzleHighlight,
		type ResultOutcome
	} from '#lib/practice/history.ts';

	/** `session`: sesi tidak ada, user perlu memilih ulang; `request`: gagal memuat. */
	type LoadError = { kind: 'session' | 'request'; message: string };

	const SESSION_NOT_FOUND = 'Sesi tidak ditemukan. Pilih sesi lain dari daftar.';

	const OUTCOMES: Record<ResultOutcome, { label: string; icon: LucideIcon; class: string }> = {
		clean: { label: 'Bersih', icon: Check, class: 'bg-accent text-accent-fg' },
		recovered: { label: 'Lolos dengan salah', icon: RotateCcw, class: 'bg-accent-soft text-fg' },
		failed: { label: 'Gagal', icon: X, class: 'border border-fg-muted text-fg' },
		pending: { label: 'Belum dijawab', icon: Clock, class: 'text-fg-muted' },
		absent: { label: 'Tidak ada di run ini', icon: Minus, class: 'text-fg-muted' }
	};

	const HIGHLIGHT_INFO: Record<PuzzleHighlight, { label: string; icon: LucideIcon }> = {
		struggling: { label: 'Bermasalah', icon: CircleAlert },
		worsening: { label: 'Memburuk', icon: TrendingDown },
		improving: { label: 'Membaik', icon: TrendingUp }
	};

	let ref = $state.raw<PracticeSessionRef | null>(null);
	let history = $state.raw<PracticeHistory | null>(null);
	let loadError = $state.raw<LoadError | null>(null);
	/** Naik saat user menekan "Coba lagi"; memicu $effect pemuat. */
	let attempt = $state(0);
	/** Indeks run terbaru yang tampil di matriks (0 = run terbaru). */
	let offset = $state(0);
	let onlyHighlighted = $state(false);

	// Kolom aplikasi selalu sempit, jadi tabel per puzzle memuat 4 latihan sekaligus.
	const windowSize = 4;

	const title = $derived(
		ref ? `${humanizeSlug(ref.collection)} · ${bandShortName(ref.band)}` : 'Riwayat sesi'
	);

	useShellChrome(() => ({ header: topBar }));
	const view = $derived(history ? buildHistoryView(history) : null);
	const runs = $derived(history?.runs ?? []);
	const visible = $derived(runWindow(runs.length, offset, windowSize));
	/** Kolom matriks: terlama di kiri agar kemajuan terbaca dari kiri ke kanan. */
	const columns = $derived(
		runs
			.slice(visible.start, visible.end)
			.map((run, i) => ({
				run,
				index: visible.start + i,
				ordinal: runOrdinal(visible.start + i, runs.length)
			}))
			.reverse()
	);
	const highlightedCount = $derived(
		view ? HIGHLIGHTS.reduce((sum, key) => sum + view.counts[key], 0) : 0
	);
	const rows = $derived(
		view ? (onlyHighlighted ? view.rows.filter((row) => row.highlight) : view.rows) : []
	);
	const running = $derived(runs.find((run) => run.status === 'running') ?? null);
	/** Nilai query `?sesi=` untuk tautan ke halaman latihan. */
	const sessionParam = $derived(ref ? encodeURIComponent(formatSessionRef(ref)) : null);

	// Query dibaca di browser saja: url.searchParams tidak boleh diakses saat prerender.
	$effect(() => {
		ref = parseSessionRef(page.url.searchParams.get('sesi'));
	});

	$effect(() => {
		void attempt;
		const target = ref;
		history = null;
		loadError = null;
		offset = 0;
		onlyHighlighted = false;
		if (!target) {
			loadError = { kind: 'session', message: SESSION_NOT_FOUND };
			return;
		}
		// Data dibaca dari perangkat dan tidak bisa dibatalkan; `controller` hanya menandai hasil basi.
		const controller = new AbortController();
		practiceApi
			.getHistory(target)
			.then((loaded) => {
				if (!controller.signal.aborted) history = loaded;
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				loadError =
					err instanceof DataNotFoundError
						? { kind: 'session', message: SESSION_NOT_FOUND }
						: { kind: 'request', message: errorMessage(err) };
			});
		return () => controller.abort();
	});

	function shift(by: number) {
		offset = runWindow(runs.length, visible.offset + by, windowSize).offset;
	}

	function statusLabel(run: HistoryRun): string {
		if (run.status === 'abandoned') return 'Dihentikan';
		if (run.status === 'running') return 'Berjalan';
		return 'Selesai';
	}
</script>

<svelte:head>
	<title>{ref ? `Riwayat sesi ${ref.number} · ` : ''}Riwayat sesi · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar
		title="Riwayat{ref ? ` sesi ${ref.number}` : ''}"
		eyebrow={title}
		back="/puzzle"
		backLabel="Pilih sesi"
	/>
{/snippet}

{#snippet badge(icon: LucideIcon, label: string)}
	{@const Icon = icon}
	<span
		class="inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-fg-muted"
	>
		<Icon class="size-3" aria-hidden="true" />
		{label}
	</span>
{/snippet}

{#snippet cell(outcome: ResultOutcome, label: string)}
	{@const info = OUTCOMES[outcome]}
	{@const Icon = info.icon}
	<span
		class="mx-auto flex size-7 items-center justify-center rounded-md {info.class}"
		role="img"
		aria-label="{label}: {info.label}"
		title={info.label}
	>
		<Icon class="size-4" aria-hidden="true" />
	</span>
{/snippet}

<section class="flex flex-col gap-6">
	{#if loadError}
		<div
			role="alert"
			class="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface-raised p-4"
		>
			<p>{loadError.message}</p>
			{#if loadError.kind === 'session'}
				<a
					href={resolve('/puzzle')}
					class="flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<ArrowLeft class="size-4" aria-hidden="true" />
					<span>Pilih sesi</span>
				</a>
			{:else}
				<button
					type="button"
					onclick={() => attempt++}
					class="flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<RefreshCw class="size-4" aria-hidden="true" />
					<span>Coba lagi</span>
				</button>
			{/if}
		</div>
	{:else if !history || !view}
		<p class="flex items-center gap-2 text-fg-muted" aria-live="polite">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			<span>Memuat riwayat…</span>
		</p>
	{:else if runs.length === 0}
		<div
			class="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface-raised p-4"
		>
			<p class="font-semibold">Sesi ini belum pernah dilatih</p>
			<p class="text-sm text-fg-muted">
				Setiap kali latihan sesi ini selesai atau dihentikan, hasilnya muncul di sini agar bisa
				dibandingkan dengan latihan sebelumnya.
			</p>
			{#if sessionParam}
				<a
					href="{resolve('/puzzle/latihan')}?sesi={sessionParam}"
					class="flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<Play class="size-4" aria-hidden="true" />
					<span>Mulai latihan</span>
				</a>
			{/if}
		</div>
	{:else}
		{#if sessionParam}
			<a
				href="{resolve('/puzzle/latihan')}?sesi={sessionParam}"
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
			>
				<Play class="size-4" aria-hidden="true" />
				<span>{running ? 'Lanjutkan latihan yang berjalan' : 'Latih lagi'}</span>
			</a>
		{/if}
		{#if history.current_from === 'run'}
			<p class="text-sm text-fg-muted">
				Isi sesi saat ini tidak tersedia di perangkat, jadi daftar puzzle dan tanda "Isi sesi
				berubah" mengikuti latihan terakhir.
			</p>
		{/if}

		<div class="flex flex-col gap-3">
			<h2 class="text-lg font-semibold">Latihan ({runs.length})</h2>
			<ol class="flex flex-col gap-2">
				{#each runs as run, index (run.id)}
					{@const markers = runMarkers(run)}
					{@const ordinal = runOrdinal(index, runs.length)}
					<li
						class="rounded-xl border bg-surface-raised p-3 {markers.abandoned
							? 'border-dashed border-fg-muted opacity-75'
							: 'border-border'}"
					>
						<div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
							<p class="font-semibold">Latihan ke-{ordinal}</p>
							<p class="text-xs text-fg-muted">{formatRunDate(run.started_at)}</p>
						</div>
						<div class="mt-1.5 flex flex-wrap gap-1.5">
							{#if markers.abandoned}
								{@render badge(LogOut, statusLabel(run))}
							{:else if markers.running}
								{@render badge(Play, statusLabel(run))}
							{:else}
								{@render badge(Check, statusLabel(run))}
							{/if}
							{#if markers.changed}
								{@render badge(TriangleAlert, 'Isi sesi berubah')}
							{/if}
						</div>
						<dl class="mt-3 grid grid-cols-3 gap-2 text-sm">
							<div>
								<dt class="text-xs text-fg-muted">Benar pertama</dt>
								<dd class="font-semibold">{formatAccuracy(run.summary.first_try_accuracy)}</dd>
							</div>
							<div>
								<dt class="text-xs text-fg-muted">Terpecahkan</dt>
								<dd class="font-semibold">{run.summary.solved}/{run.summary.total}</dd>
							</div>
							<div>
								<dt class="text-xs text-fg-muted">Median</dt>
								<dd class="font-semibold">{formatDuration(run.summary.median_duration_ms)}</dd>
							</div>
						</dl>
					</li>
				{/each}
			</ol>
			{#if runs.some((run) => run.status === 'abandoned' || !run.hash_matches_current)}
				<p class="text-xs text-fg-muted">
					Latihan yang dihentikan tidak dihitung saat menilai kemajuan. "Isi sesi berubah" berarti
					daftar puzzle sesi sudah diperbarui sejak latihan itu; hasilnya tetap dicocokkan untuk
					puzzle yang masih ada.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-3">
			<h2 class="text-lg font-semibold">Per puzzle</h2>

			<ul class="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-fg-muted" aria-label="Keterangan">
				{#each Object.entries(OUTCOMES) as [key, info] (key)}
					{@const Icon = info.icon}
					<li class="flex items-center gap-1.5">
						<span class="flex size-5 items-center justify-center rounded {info.class}">
							<Icon class="size-3" aria-hidden="true" />
						</span>
						{info.label}
					</li>
				{/each}
			</ul>

			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="flex rounded-xl border border-border bg-surface-raised p-0.5 text-sm">
					<button
						type="button"
						aria-pressed={!onlyHighlighted}
						onclick={() => (onlyHighlighted = false)}
						class="min-h-10 rounded-lg px-3 font-medium transition-colors {onlyHighlighted
							? 'text-fg-muted'
							: 'bg-accent text-accent-fg'}"
					>
						Semua
					</button>
					<button
						type="button"
						aria-pressed={onlyHighlighted}
						onclick={() => (onlyHighlighted = true)}
						class="min-h-10 rounded-lg px-3 font-medium transition-colors {onlyHighlighted
							? 'bg-accent text-accent-fg'
							: 'text-fg-muted'}"
					>
						Perlu perhatian ({highlightedCount})
					</button>
				</div>

				{#if visible.hasNewer || visible.hasOlder}
					<div class="flex items-center gap-1">
						<button
							type="button"
							onclick={() => shift(windowSize)}
							disabled={!visible.hasOlder}
							aria-label="Tampilkan latihan yang lebih lama"
							class="flex size-11 items-center justify-center rounded-lg border border-border bg-surface-raised transition-opacity disabled:opacity-40"
						>
							<ChevronLeft class="size-5" aria-hidden="true" />
						</button>
						<button
							type="button"
							onclick={() => shift(-windowSize)}
							disabled={!visible.hasNewer}
							aria-label="Tampilkan latihan yang lebih baru"
							class="flex size-11 items-center justify-center rounded-lg border border-border bg-surface-raised transition-opacity disabled:opacity-40"
						>
							<ChevronRight class="size-5" aria-hidden="true" />
						</button>
					</div>
				{/if}
			</div>

			{#if visible.hasNewer || visible.hasOlder}
				<p class="-mt-1 text-xs text-fg-muted">
					Menampilkan latihan ke-{runOrdinal(visible.end - 1, runs.length)}–{runOrdinal(
						visible.start,
						runs.length
					)} dari {runs.length}.
				</p>
			{/if}

			{#if rows.length === 0}
				<p class="rounded-xl border border-border bg-surface-raised p-4 text-sm text-fg-muted">
					{onlyHighlighted
						? 'Tidak ada puzzle yang perlu perhatian. Sorotan muncul setelah sesi selesai dilatih minimal dua kali.'
						: 'Sesi ini tidak berisi puzzle.'}
				</p>
			{:else}
				<!-- overflow-clip, bukan overflow-hidden, agar header tabel tetap bisa sticky. -->
				<div class="overflow-clip rounded-xl border border-border bg-surface-raised">
					<table class="w-full table-fixed text-sm">
						<caption class="sr-only">
							Hasil tiap puzzle di tiap latihan, kolom terkiri latihan paling lama
						</caption>
						<!-- Tetap terlihat di bawah TopBar saat baris digulir. Garis bawahnya lewat shadow,
						     karena border tabel (border-collapse) tidak ikut sticky. -->
						<thead
							class="sticky top-[calc(var(--app-header-h)+1px+env(safe-area-inset-top))] z-10 bg-surface-raised shadow-[0_1px_0_var(--border)]"
						>
							<tr class="text-xs text-fg-muted">
								<th scope="col" class="w-10 py-2 font-medium">No</th>
								{#each columns as { run, ordinal } (run.id)}
									{@const markers = runMarkers(run)}
									<th
										scope="col"
										class="py-2 font-medium {markers.abandoned ? 'opacity-60' : ''}"
										title="Latihan ke-{ordinal}, {formatRunDate(run.started_at)}"
									>
										<span class="block font-semibold text-fg">#{ordinal}</span>
										<span class="block">{formatRunDay(run.started_at)}</span>
										<span class="flex h-3.5 items-center justify-center gap-0.5">
											{#if markers.abandoned}
												<LogOut class="size-3" aria-label="Dihentikan" />
											{:else if markers.running}
												<Play class="size-3" aria-label="Berjalan" />
											{/if}
											{#if markers.changed}
												<TriangleAlert class="size-3" aria-label="Isi sesi berubah" />
											{/if}
										</span>
									</th>
								{/each}
								<th scope="col" class="w-24 py-2 pe-2 text-start font-medium">Sorotan</th>
							</tr>
						</thead>
						<tbody>
							{#each rows as row (row.puzzleId)}
								<tr class="border-t border-border first:border-t-0">
									<th scope="row" class="py-1.5 text-center font-medium tabular-nums">
										{row.position}
									</th>
									{#each columns as { run, index, ordinal } (run.id)}
										<td class="py-1.5 {run.status === 'abandoned' ? 'opacity-60' : ''}">
											{@render cell(
												row.outcomes[index],
												`Puzzle ${row.position}, latihan ke-${ordinal}`
											)}
										</td>
									{/each}
									<td class="py-1.5 pe-2">
										{#if row.highlight}
											{@const info = HIGHLIGHT_INFO[row.highlight]}
											{@const Icon = info.icon}
											<span
												class="flex items-center gap-1 text-xs font-medium {row.highlight ===
												'improving'
													? 'text-fg-muted'
													: 'text-accent'}"
											>
												<Icon class="size-3.5 shrink-0" aria-hidden="true" />
												{info.label}
											</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<p class="text-xs text-fg-muted">
					Sorotan membandingkan dua latihan selesai terakhir yang memuat puzzle itu. "Bermasalah"
					berarti puzzle itu tidak bersih di keduanya.
				</p>
			{/if}
		</div>
	{/if}
</section>
