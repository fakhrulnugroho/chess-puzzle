<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		ArrowLeft,
		Check,
		LoaderCircle,
		Play,
		RefreshCw,
		SlidersHorizontal
	} from '@lucide/svelte';
	import { puzzleApi } from '#lib/api/client.ts';
	import {
		errorMessage,
		formatSessionRef,
		humanizeSlug,
		type PracticeSessionInfo
	} from '#lib/api/puzzle.ts';
	import TopBar from '#lib/components/TopBar.svelte';
	import { bandName, bandShortName, readBand } from '#lib/puzzle/band.ts';
	import {
		blockIndexOf,
		collectionProgress,
		hasSessionHistory,
		locateCollection,
		parseCollectionRef,
		sessionBlocks,
		SESSION_BLOCK_SIZE,
		typicalSessionSize,
		type CollectionRef,
		type LocatedCollection
	} from '#lib/puzzle/catalog.ts';
	import { useShellChrome } from '#lib/shell.svelte.ts';

	/**
	 * `collection`: koleksi tidak ada, user perlu memilih ulang; `band`: band belum dipilih atau
	 * koleksinya tidak punya sesi di band itu, user perlu memilih band; `request`: gagal memuat.
	 */
	type LoadError = { kind: 'collection' | 'band' | 'request'; message: string };

	const COLLECTION_NOT_FOUND = 'Koleksi tidak ditemukan. Pilih koleksi lain dari daftar.';
	const NO_BAND = 'Pilih level dulu untuk melihat sesi koleksi ini.';

	/** Band pilihan di halaman Puzzle; sesi yang ditampilkan milik band ini. */
	const band = readBand();

	let ref = $state.raw<CollectionRef | null>(null);
	let located = $state.raw<LocatedCollection | null>(null);
	let loadError = $state.raw<LoadError | null>(null);
	/** Naik saat user menekan "Coba lagi"; memicu $effect pemuat. */
	let attempt = $state(0);
	/** Tujuan petak sesi: halaman riwayat bila true, latihan bila false. */
	let showHistory = $state(false);
	/** Blok petak yang dipilih user; null = blok yang memuat sesi berikutnya. */
	let pickedBlock = $state<number | null>(null);
	let chipRow = $state<HTMLElement>();

	const collection = $derived(located?.collection ?? null);
	const sessions = $derived(collection?.sessions ?? []);
	const progress = $derived(collection ? collectionProgress(collection) : null);
	const typicalSize = $derived(typicalSessionSize(sessions));
	const blocks = $derived(sessionBlocks(sessions.length));
	const currentBlock = $derived(pickedBlock ?? blockIndexOf(progress?.next ?? 1, sessions.length));
	const visibleSessions = $derived(
		sessions.slice(currentBlock * SESSION_BLOCK_SIZE, (currentBlock + 1) * SESSION_BLOCK_SIZE)
	);
	const title = $derived(collection?.name ?? (ref ? humanizeSlug(ref.collection) : 'Koleksi'));
	const eyebrow = $derived(
		located && band !== null
			? [located.sourceName, ...located.groupNames, bandShortName(band)].join(' · ')
			: undefined
	);

	useShellChrome(() => ({ header: topBar }));

	// Query dibaca di browser saja: url.searchParams tidak boleh diakses saat prerender.
	$effect(() => {
		ref = parseCollectionRef(page.url.searchParams.get('k'));
	});

	$effect(() => {
		void attempt;
		const target = ref;
		located = null;
		loadError = null;
		pickedBlock = null;
		if (!target) {
			loadError = { kind: 'collection', message: COLLECTION_NOT_FOUND };
			return;
		}
		if (band === null) {
			loadError = { kind: 'band', message: NO_BAND };
			return;
		}
		const chosen = band;
		const controller = new AbortController();
		puzzleApi
			.getSessionCatalog(chosen, { signal: controller.signal })
			.then(async (catalog) => {
				if (controller.signal.aborted) return;
				const found = locateCollection(catalog, target);
				if (found) {
					located = found;
					return;
				}
				const error = await notFoundError(target, chosen);
				if (!controller.signal.aborted) loadError = error;
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				loadError = { kind: 'request', message: errorMessage(err) };
			});
		return () => controller.abort();
	});

	// Deret blok bisa lebih lebar dari layar: geser agar blok terpilih terlihat di tengah.
	$effect(() => {
		const chip = chipRow?.children[currentBlock];
		if (!chipRow || !(chip instanceof HTMLElement)) return;
		chipRow.scrollLeft = chip.offsetLeft - (chipRow.clientWidth - chip.offsetWidth) / 2;
	});

	/** Galat koleksi yang tidak ada di band `chosen`: tidak ada sama sekali, atau hanya di band lain. */
	async function notFoundError(target: CollectionRef, chosen: number): Promise<LoadError> {
		const catalog = await puzzleApi.getCatalog();
		const entry = catalog.bands.find((item) => item.band === chosen);
		if (entry && catalog.collections.some((item) => item.collection === target.collection)) {
			return {
				kind: 'band',
				message: `Koleksi ini tidak punya sesi di level ${bandName(entry)}. Pilih level lain.`
			};
		}
		return { kind: 'collection', message: COLLECTION_NOT_FOUND };
	}

	/** Nilai query `?sesi=` untuk halaman latihan dan riwayat. */
	function sessionParam(number: number) {
		if (!collection || band === null) return '';
		return encodeURIComponent(
			formatSessionRef({ collection: collection.collection, band, number })
		);
	}

	const formatCount = (count: number) => count.toLocaleString('id-ID');

	function ctaLabel(next: number, active: boolean, completed: number) {
		if (active) return `Lanjutkan sesi ${next}`;
		return completed === 0 ? `Mulai sesi ${next}` : `Lanjut ke sesi ${next}`;
	}

	function sessionLabel(session: PracticeSessionInfo) {
		let label = `${showHistory ? 'Riwayat sesi' : 'Sesi'} ${session.number}, ${session.count} puzzle`;
		if (session.completed_runs > 0) label += `, selesai ${session.completed_runs} kali`;
		if (session.active) label += ', sedang berjalan';
		return label;
	}

	/** Belum dimainkan: kartu terang. Selesai: isian abu-abu. Berjalan: aksen. */
	function tileClass(session: PracticeSessionInfo) {
		if (session.active) return 'border-accent bg-accent-soft text-fg';
		if (session.completed_runs > 0) return 'border-transparent bg-border/60 text-fg-muted';
		return 'border-border bg-surface-raised text-fg';
	}
</script>

<svelte:head>
	<title>{title} · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar {title} {eyebrow} back="/puzzle" backLabel="Pilih koleksi" />
{/snippet}

{#snippet tileContent(session: PracticeSessionInfo)}
	<span class="flex items-center gap-0.5 font-semibold">
		{#if session.active}
			<Play class="size-3 fill-current text-accent" aria-hidden="true" />
		{/if}
		{session.number}
	</span>
	{#if session.count !== typicalSize}
		<span class="text-xs text-fg-muted">{session.count} puzzle</span>
	{/if}
{/snippet}

<section class="flex flex-col gap-6">
	{#if loadError}
		<div
			role="alert"
			class="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface-raised p-4"
		>
			<p>{loadError.message}</p>
			{#if loadError.kind === 'collection'}
				<a
					href={resolve('/puzzle')}
					class="flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<ArrowLeft class="size-4" aria-hidden="true" />
					<span>Pilih koleksi</span>
				</a>
			{:else if loadError.kind === 'band'}
				<a
					href={resolve('/puzzle/level')}
					class="flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<SlidersHorizontal class="size-4" aria-hidden="true" />
					<span>Pilih level</span>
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
	{:else if !collection || !progress}
		<p class="flex items-center gap-2 text-fg-muted" aria-live="polite">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			<span>Memuat koleksi…</span>
		</p>
	{:else}
		<div class="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4">
			<div class="flex flex-col gap-1.5">
				<p class="font-semibold">
					{formatCount(progress.completed)} dari {formatCount(progress.total)} sesi selesai
				</p>
				<div
					class="h-1.5 overflow-hidden rounded-full bg-border"
					role="progressbar"
					aria-label="Sesi selesai"
					aria-valuemin={0}
					aria-valuemax={progress.total}
					aria-valuenow={progress.completed}
				>
					<div class="h-full rounded-full bg-accent" style:width="{progress.ratio * 100}%"></div>
				</div>
				<p class="text-sm text-fg-muted">
					{formatCount(collection.total)} puzzle{#if typicalSize}&nbsp;· {typicalSize} puzzle per sesi{/if}
				</p>
			</div>
			{#if progress.next !== null}
				<a
					href="{resolve('/puzzle/latihan')}?sesi={sessionParam(progress.next)}"
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
				>
					<Play class="size-4" aria-hidden="true" />
					<span>{ctaLabel(progress.next, progress.nextActive, progress.completed)}</span>
				</a>
			{:else}
				<p class="flex items-center gap-2 text-sm text-fg-muted">
					<Check class="size-4" aria-hidden="true" />
					Semua sesi sudah pernah diselesaikan.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-3">
			<div class="flex items-center justify-between gap-3">
				<h2 class="text-lg font-bold tracking-tight">Sesi</h2>
				<div
					class="flex rounded-lg border border-border bg-surface-raised p-0.5 text-sm"
					role="group"
					aria-label="Buka sesi untuk"
				>
					<button
						type="button"
						aria-pressed={!showHistory}
						onclick={() => (showHistory = false)}
						class="min-h-10 rounded-md px-3 font-medium transition-colors {showHistory
							? 'text-fg-muted'
							: 'bg-accent text-accent-fg'}"
					>
						Latihan
					</button>
					<button
						type="button"
						aria-pressed={showHistory}
						onclick={() => (showHistory = true)}
						class="min-h-10 rounded-md px-3 font-medium transition-colors {showHistory
							? 'bg-accent text-accent-fg'
							: 'text-fg-muted'}"
					>
						Riwayat
					</button>
				</div>
			</div>
			<p class="-mt-1 text-sm text-fg-muted">
				{showHistory
					? 'Ketuk sesi untuk melihat hasil latihan sebelumnya. Sesi yang belum pernah selesai tidak punya riwayat.'
					: 'Ketuk sesi untuk mulai berlatih. Puzzle di dalamnya dimainkan berurutan.'}
			</p>

			{#if blocks.length > 1}
				<div
					bind:this={chipRow}
					class="relative -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1"
					role="group"
					aria-label="Rentang sesi"
				>
					{#each blocks as block, index (block.first)}
						{@const hasActive = sessions
							.slice(block.first - 1, block.last)
							.some((session) => session.active)}
						<button
							type="button"
							aria-pressed={index === currentBlock}
							onclick={() => (pickedBlock = index)}
							class="flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-lg border px-3 text-sm font-medium tabular-nums transition-colors {index ===
							currentBlock
								? 'border-accent bg-accent text-accent-fg'
								: 'border-border bg-surface-raised text-fg-muted'}"
						>
							{block.first}–{block.last}
							{#if hasActive}
								<span
									class="size-1.5 rounded-full {index === currentBlock
										? 'bg-accent-fg'
										: 'bg-accent'}"
									aria-hidden="true"
								></span>
								<span class="sr-only">(berisi sesi berjalan)</span>
							{/if}
						</button>
					{/each}
				</div>
			{/if}

			<ul class="grid grid-cols-5 gap-2">
				{#each visibleSessions as session (session.number)}
					{@const enabled = !showHistory || hasSessionHistory(session)}
					<li class="relative">
						{#if enabled}
							<a
								href="{resolve(
									showHistory ? '/puzzle/riwayat' : '/puzzle/latihan'
								)}?sesi={sessionParam(session.number)}"
								aria-label={sessionLabel(session)}
								class="flex min-h-12 flex-col items-center justify-center rounded-lg border tabular-nums transition-colors hover:border-accent active:opacity-80 {tileClass(
									session
								)}"
							>
								{@render tileContent(session)}
							</a>
						{:else}
							<!-- Tidak ada riwayat untuk dibuka: petak redup dan tidak bisa diketuk. -->
							<span
								aria-label="Sesi {session.number}, belum ada riwayat"
								role="img"
								class="flex min-h-12 flex-col items-center justify-center rounded-lg border border-dashed border-border text-fg-muted tabular-nums opacity-50"
							>
								{@render tileContent(session)}
							</span>
						{/if}
						<!-- Jumlah run selesai; artinya ikut dibacakan lewat aria-label tautan. -->
						{#if session.completed_runs > 0}
							<span
								aria-hidden="true"
								class="pointer-events-none absolute -end-1 -top-1.5 flex items-center gap-0.5 rounded-full border border-border bg-surface-raised ps-0.5 pe-1 text-xs leading-4 font-medium text-fg-muted"
							>
								<Check class="size-3" />{session.completed_runs}
							</span>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>
