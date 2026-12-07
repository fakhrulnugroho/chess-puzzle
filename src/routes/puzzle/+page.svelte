<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		Check,
		ChevronDown,
		ChevronRight,
		LoaderCircle,
		RefreshCw,
		Search,
		X,
		Zap
	} from '@lucide/svelte';
	import { puzzleApi } from '#lib/api/client.ts';
	import ActiveRunCard from '#lib/components/ActiveRunCard.svelte';
	import LevelIcon from '#lib/components/LevelIcon.svelte';
	import {
		errorMessage,
		groupSessionCatalog,
		type DataSource,
		type PracticeSessionCollection,
		type SessionGroupNode
	} from '#lib/api/puzzle.ts';
	import type { CatalogBand } from '#lib/puzzle/band-dataset.ts';
	import { bandName, formatBytes, readBand } from '#lib/puzzle/band.ts';
	import {
		collectionProgress,
		filterSessionCatalog,
		formatCollectionRef
	} from '#lib/puzzle/catalog.ts';

	/** Band di katalog; `null` selagi katalog dimuat. */
	let bands = $state.raw<CatalogBand[] | null>(null);
	/**
	 * Band yang dipilih di halaman band; `null` bila belum dipilih atau pilihan lama tidak ada lagi
	 * di katalog.
	 */
	let band = $state<number | null>(readBand());
	/** Berkas band pilihan tersimpan di perangkat; `null` selagi diperiksa. */
	let bandStored = $state<boolean | null>(null);
	let groups = $state.raw<SessionGroupNode[] | null>(null);
	let source = $state.raw<DataSource | null>(null);
	/** Daftar koleksi apa adanya dari katalog, untuk mencari nama koleksi run yang berjalan. */
	let collections = $state.raw<PracticeSessionCollection[]>([]);
	let error = $state<string | null>(null);
	let attempt = $state(0);
	let query = $state('');

	const searching = $derived(query.trim() !== '');
	const bandEntry = $derived(bands?.find((item) => item.band === band) ?? null);
	const shown = $derived(groups ? filterSessionCatalog(groups, query) : null);

	// Diambil di browser: $effect tidak berjalan saat prerender. `attempt` memicu muat ulang. Berkas
	// band pilihan diunduh bila belum ada di perangkat (mis. setelah data diperbarui), dan prosesnya
	// ditampilkan sebagai unduhan.
	$effect(() => {
		void attempt;
		const chosen = band;
		const controller = new AbortController();
		const options = { signal: controller.signal };
		error = null;
		groups = null;
		bandStored = null;
		puzzleApi
			.getCatalog()
			.then(async (catalog) => {
				if (controller.signal.aborted) return;
				bands = catalog.bands;
				source = catalog.source;
				if (chosen === null) return;
				if (!catalog.bands.some((item) => item.band === chosen)) {
					band = null;
					return;
				}
				const storedBefore = (await puzzleApi.storedBands()).has(chosen);
				if (controller.signal.aborted) return;
				bandStored = storedBefore;
				const sessions = await puzzleApi.getSessionCatalog(chosen, options);
				if (controller.signal.aborted) return;
				collections = sessions.collections;
				groups = groupSessionCatalog(sessions);
				// Tanpa Cache API berkasnya hanya ada di memori, jadi statusnya diperiksa ulang.
				if (!storedBefore) bandStored = (await puzzleApi.storedBands()).has(chosen);
			})
			.catch((err: unknown) => {
				if (controller.signal.aborted) return;
				error = errorMessage(err);
			});
		return () => controller.abort();
	});

	const formatCount = (count: number) => count.toLocaleString('id-ID');

	/** Nama koleksi run dari katalog, agar kartu atas memakai nama yang sama dengan daftar. */
	const runCollectionName = (run: { collection: string }) =>
		collections.find((c) => c.collection === run.collection)?.name;

	/** Ringkasan baris koleksi: kemajuan bila sudah dimulai, ukuran koleksi bila belum. */
	function collectionMeta(collection: PracticeSessionCollection) {
		const { completed, total } = collectionProgress(collection);
		if (completed > 0) return `${formatCount(completed)} dari ${formatCount(total)} sesi selesai`;
		return `${formatCount(total)} sesi · ${formatCount(collection.total)} puzzle`;
	}
</script>

<svelte:head>
	<title>Puzzle · Chess Puzzle</title>
</svelte:head>

<!-- Penanda jalur latihan yang berjalan; berupa teks, jadi tidak bergantung pada warna saja. -->
{#snippet runningBadge()}
	<span
		class="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium tracking-normal text-fg normal-case"
	>
		<span class="size-1.5 rounded-full bg-accent" aria-hidden="true"></span>
		Berjalan
	</span>
{/snippet}

{#snippet collectionItem(collection: PracticeSessionCollection)}
	{@const progress = collectionProgress(collection)}
	<li class="border-t border-border first:border-t-0">
		<a
			href="{resolve('/puzzle/koleksi')}?k={encodeURIComponent(formatCollectionRef(collection))}"
			class="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-border/40 active:bg-border/60"
		>
			<span class="min-w-0">
				<span class="block text-sm font-medium">{collection.name}</span>
				<span class="block text-xs text-fg-muted">{collectionMeta(collection)}</span>
				{#if progress.completed > 0}
					<span
						class="mt-1.5 block h-1 w-24 overflow-hidden rounded-full bg-border"
						aria-hidden="true"
					>
						<span class="block h-full rounded-full bg-accent" style:width="{progress.ratio * 100}%"
						></span>
					</span>
				{/if}
			</span>
			<span class="flex shrink-0 items-center gap-2">
				{#if collection.active}{@render runningBadge()}{/if}
				<ChevronRight class="size-4 text-fg-muted" aria-hidden="true" />
			</span>
		</a>
	</li>
{/snippet}

<section class="flex flex-col gap-6">
	<div>
		<h1 class="text-2xl font-bold tracking-tight">Puzzle</h1>
		<p class="mt-1 text-fg-muted">Pilih koleksi, lalu pilih sesinya.</p>
	</div>

	<ActiveRunCard collectionName={runCollectionName} />

	<a
		href={resolve('/puzzle/rush')}
		class="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 transition-colors hover:bg-border/40 active:bg-border/60"
	>
		<Zap class="size-5 shrink-0 text-accent" aria-hidden="true" />
		<span class="min-w-0 flex-1">
			<span class="block font-semibold">Puzzle Rush</span>
			<span class="block text-sm text-fg-muted"> Puzzle beruntun dengan waktu terbatas. </span>
		</span>
		<ChevronRight class="size-5 shrink-0 text-fg-muted" aria-hidden="true" />
	</a>

	{#if error}
		<div
			role="alert"
			class="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface-raised p-4"
		>
			<p>{error}</p>
			<button
				type="button"
				onclick={() => attempt++}
				class="flex min-h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
			>
				<RefreshCw class="size-4" aria-hidden="true" />
				<span>Coba lagi</span>
			</button>
		</div>
	{:else if !bands}
		<p class="flex items-center gap-2 text-fg-muted" aria-live="polite">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			<span>Memuat daftar level…</span>
		</p>
	{/if}

	{#if bands && bands.length > 0}
		<a
			href={resolve('/puzzle/level')}
			class="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 transition-colors hover:bg-border/40 active:bg-border/60"
		>
			{#if bandEntry}
				<LevelIcon band={bandEntry.band} class="size-6 shrink-0 text-fg-muted" />
			{/if}
			<span class="min-w-0 flex-1">
				<span class="block text-xs font-medium text-fg-muted">Level</span>
				{#if bandEntry}
					<span class="block font-semibold">{bandName(bandEntry)}</span>
					{#if bandStored}
						<span class="flex items-center gap-1 text-xs text-fg-muted">
							<Check class="size-3" aria-hidden="true" />
							Tersimpan untuk offline
						</span>
					{:else if bandStored === false}
						<span class="block text-xs text-fg-muted">Belum tersimpan di perangkat</span>
					{/if}
				{:else}
					<span class="block font-semibold">Pilih level</span>
					<span class="block text-xs text-fg-muted">
						Sesi latihan dikelompokkan menurut rating puzzle.
					</span>
				{/if}
			</span>
			<span class="flex shrink-0 items-center gap-1 text-sm font-medium text-accent">
				{bandEntry ? 'Ganti' : 'Pilih'}
				<ChevronRight class="size-4" aria-hidden="true" />
			</span>
		</a>
	{/if}

	{#if error || !bands}
		<!-- Galat dan pemuatan katalog sudah ditampilkan di atas. -->
	{:else if band === null}
		<p class="text-fg-muted">Pilih level yang sesuai kemampuanmu untuk melihat koleksinya.</p>
	{:else if !groups || !shown}
		<p class="flex items-center gap-2 text-fg-muted" aria-live="polite">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			<span>
				{#if bandStored === false && bandEntry}
					Mengunduh level {bandName(bandEntry)} ({formatBytes(bandEntry.bytes)})…
				{:else}
					Memuat daftar sesi…
				{/if}
			</span>
		</p>
	{:else if groups.length === 0}
		<p class="text-fg-muted">Belum ada sesi latihan di level ini.</p>
	{:else}
		<!-- Tombol hapus bawaan WebKit disembunyikan: warnanya tidak ikut token dan targetnya terlalu kecil. -->
		<div class="relative">
			<label class="block">
				<span class="sr-only">Cari koleksi</span>
				<Search
					class="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted"
					aria-hidden="true"
				/>
				<input
					bind:value={query}
					type="search"
					placeholder="Cari koleksi…"
					autocomplete="off"
					spellcheck="false"
					class="min-h-11 w-full rounded-xl border border-border bg-surface-raised ps-9 pe-11 text-base outline-none focus:border-accent [&::-webkit-search-cancel-button]:appearance-none"
				/>
			</label>
			{#if query !== ''}
				<button
					type="button"
					onclick={() => (query = '')}
					aria-label="Hapus pencarian"
					class="absolute end-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-xl text-fg-muted transition-colors hover:text-fg"
				>
					<X class="size-4" aria-hidden="true" />
				</button>
			{/if}
		</div>

		{#if shown.length === 0}
			<p class="text-fg-muted" aria-live="polite">
				Tidak ada koleksi yang cocok dengan “{query.trim()}”.
			</p>
		{/if}

		<div class="flex flex-col gap-3">
			{#each shown as group (group.path)}
				<!-- Tanpa overflow-hidden agar header grup bisa sticky saat daftar koleksinya digulir. -->
				<!-- Saat mencari, semua grup yang cocok dibuka agar hasilnya langsung terlihat. Grup
						 dengan latihan berjalan tidak dibuka otomatis: kartu di atas sudah memberi jalan
						 lanjut, dan daftar panjangnya akan mengubur grup lain. -->
				<details
					open={searching}
					class="group/section rounded-xl border border-border bg-surface-raised"
				>
					<summary
						class="sticky top-[calc(var(--app-header-h)+1px+env(safe-area-inset-top))] z-10 flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl bg-surface-raised px-4 py-3 group-open/section:rounded-b-none group-open/section:border-b group-open/section:border-border [&::-webkit-details-marker]:hidden"
					>
						<span class="min-w-0">
							<span class="block font-semibold">{group.name}</span>
							<span class="block text-sm text-fg-muted">
								{formatCount(group.collectionCount)} koleksi
							</span>
						</span>
						<span class="flex shrink-0 items-center gap-2">
							{#if group.active}{@render runningBadge()}{/if}
							<ChevronDown
								class="size-5 text-fg-muted transition-transform group-open/section:rotate-180"
								aria-hidden="true"
							/>
						</span>
					</summary>
					{#if group.collections.length > 0}
						<ul>
							{#each group.collections as collection (collection.collection)}
								{@render collectionItem(collection)}
							{/each}
						</ul>
					{/if}
					{#each group.children as child (child.path)}
						<h3
							class="flex min-h-9 items-center justify-between gap-2 border-t border-border bg-surface px-4 py-1.5 text-xs font-semibold tracking-wide text-fg-muted uppercase"
						>
							{child.name}
							{#if child.active}{@render runningBadge()}{/if}
						</h3>
						<ul>
							{#each child.collections as collection (collection.collection)}
								{@render collectionItem(collection)}
							{/each}
						</ul>
					{/each}
				</details>
			{/each}
		</div>

		{#if source}
			<p class="text-xs text-fg-muted">
				Sumber puzzle:
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- tautan eksternal ke sumber data -->
				<a href={source.url} target="_blank" rel="noopener noreferrer" class="underline">
					{source.name}
				</a>
				({source.license})
			</p>
		{/if}
	{/if}
</section>
