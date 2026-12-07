<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Check, Download, LoaderCircle, RefreshCw, Trash2 } from '@lucide/svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { puzzleApi } from '#lib/api/client.ts';
	import { errorMessage } from '#lib/api/puzzle.ts';
	import LevelIcon from '#lib/components/LevelIcon.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import {
		bandLabel,
		bandName,
		bandSummaries,
		bandTier,
		formatBytes,
		readBand,
		saveBand,
		type BandSummary
	} from '#lib/puzzle/band.ts';
	import { useShellChrome } from '#lib/shell.svelte.ts';

	/** Band di katalog beserta jumlah koleksinya; `null` selagi dimuat. */
	let bands = $state.raw<BandSummary[] | null>(null);
	/** Band yang berkasnya tersimpan di perangkat. */
	const stored = new SvelteSet<number>();
	/** Band yang sedang diunduh atau dihapus. */
	const pending = new SvelteMap<number, 'download' | 'remove'>();
	/** Band pilihan; band ini tidak bisa dihapus dari halaman ini. */
	let selected = $state<number | null>(readBand());
	let loadError = $state<string | null>(null);
	/** Galat aksi terakhir, ditampilkan di baris band-nya. */
	let actionError = $state.raw<{ band: number; message: string } | null>(null);
	let attempt = $state(0);

	const storedBytes = $derived(
		bands?.reduce((sum, band) => (stored.has(band.band) ? sum + band.bytes : sum), 0) ?? 0
	);

	useShellChrome(() => ({ header: topBar }));

	$effect(() => {
		void attempt;
		const controller = new AbortController();
		loadError = null;
		Promise.all([puzzleApi.getCatalog(), puzzleApi.storedBands()])
			.then(([catalog, onDevice]) => {
				if (controller.signal.aborted) return;
				bands = bandSummaries(catalog);
				stored.clear();
				for (const band of onDevice) stored.add(band);
			})
			.catch((err: unknown) => {
				if (!controller.signal.aborted) loadError = errorMessage(err);
			});
		return () => controller.abort();
	});

	/** Pesan galat aksi; gagal mengunduh hampir selalu karena tidak ada koneksi. */
	function actionMessage(err: unknown): string {
		if (err instanceof TypeError) {
			return 'Level ini tidak bisa diunduh. Sambungkan internet lalu coba lagi.';
		}
		return errorMessage(err);
	}

	/** Unduh berkas band bila belum tersimpan; `false` bila gagal. */
	async function download(band: number): Promise<boolean> {
		if (stored.has(band)) return true;
		if (pending.has(band)) return false;
		actionError = null;
		pending.set(band, 'download');
		try {
			await puzzleApi.downloadBand(band);
			stored.add(band);
			return true;
		} catch (err) {
			actionError = { band, message: actionMessage(err) };
			return false;
		} finally {
			pending.delete(band);
		}
	}

	/** Pilih band untuk latihan: unduh dulu bila perlu, lalu kembali ke daftar koleksi. */
	async function choose(band: number) {
		if (pending.has(band)) return;
		if (!(await download(band))) return;
		saveBand(band);
		selected = band;
		await goto(resolve('/puzzle'));
	}

	async function remove(band: number) {
		if (pending.has(band) || band === selected) return;
		actionError = null;
		pending.set(band, 'remove');
		try {
			await puzzleApi.removeBand(band);
			stored.delete(band);
		} catch (err) {
			actionError = { band, message: errorMessage(err) };
		} finally {
			pending.delete(band);
		}
	}

	const formatCount = (count: number) => count.toLocaleString('id-ID');

	function bandMeta(band: BandSummary): string {
		return `${formatCount(band.collections)} koleksi · ${formatCount(band.total)} puzzle · ${formatBytes(band.bytes)}`;
	}
</script>

<svelte:head>
	<title>Level · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title="Level" back="/puzzle" backLabel="Kembali ke daftar koleksi" />
{/snippet}

<section class="flex flex-col gap-6">
	<p class="text-fg-muted">
		Pilih level yang sesuai kemampuanmu. Level yang sudah diunduh tersimpan di perangkat dan bisa
		dimainkan tanpa internet.
	</p>

	{#if loadError}
		<div
			role="alert"
			class="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface-raised p-4"
		>
			<p>{loadError}</p>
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
	{:else}
		<ul class="flex flex-col gap-2">
			{#each bands as band (band.band)}
				{@const isSelected = band.band === selected}
				{@const isStored = stored.has(band.band)}
				{@const action = pending.get(band.band)}
				<li
					class="rounded-xl border bg-surface-raised {isSelected
						? 'border-accent'
						: 'border-border'}"
				>
					<div class="flex items-center gap-1 pe-1">
						<button
							type="button"
							onclick={() => choose(band.band)}
							disabled={action !== undefined}
							aria-current={isSelected ? 'true' : undefined}
							class="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl px-4 py-2.5 text-start transition-colors hover:bg-border/40 active:bg-border/60 disabled:opacity-60"
						>
							<LevelIcon band={band.band} class="size-6 shrink-0 text-fg-muted" />
							<span class="flex min-w-0 flex-col items-start">
								<span class="flex flex-wrap items-baseline gap-x-2">
									<span class="font-semibold">{bandTier(band.band)}</span>
									<span class="text-sm text-fg-muted">{bandLabel(band)}</span>
								</span>
								<span class="text-xs text-fg-muted">{bandMeta(band)}</span>
								<span class="mt-1 flex flex-wrap gap-1.5 text-xs font-medium">
									{#if isSelected}
										<span class="rounded-full bg-accent-soft px-2 py-0.5 text-fg">Dipilih</span>
									{/if}
									{#if action === 'download'}
										<span class="text-fg-muted" aria-live="polite">Mengunduh…</span>
									{:else if action === 'remove'}
										<span class="text-fg-muted" aria-live="polite">Menghapus…</span>
									{:else if isStored}
										<span class="flex items-center gap-1 text-fg-muted">
											<Check class="size-3" aria-hidden="true" />
											Tersimpan untuk offline
										</span>
									{/if}
								</span>
							</span>
						</button>
						{#if action}
							<span class="flex size-11 shrink-0 items-center justify-center text-fg-muted">
								<LoaderCircle class="size-5 animate-spin" aria-hidden="true" />
							</span>
						{:else if !isStored}
							<button
								type="button"
								onclick={() => download(band.band)}
								aria-label="Unduh level {bandName(band)} ({formatBytes(band.bytes)})"
								class="flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-border/40 hover:text-fg"
							>
								<Download class="size-5" aria-hidden="true" />
							</button>
						{:else if !isSelected}
							<button
								type="button"
								onclick={() => remove(band.band)}
								aria-label="Hapus level {bandName(band)} dari perangkat"
								class="flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-border/40 hover:text-fg"
							>
								<Trash2 class="size-5" aria-hidden="true" />
							</button>
						{/if}
					</div>
					{#if actionError?.band === band.band}
						<p role="alert" class="border-t border-border px-4 py-2 text-sm">
							{actionError.message}
						</p>
					{/if}
				</li>
			{/each}
		</ul>

		<p class="text-sm text-fg-muted">
			{#if stored.size === 0}
				Belum ada level yang tersimpan di perangkat.
			{:else}
				Tersimpan di perangkat: {formatCount(stored.size)} level · {formatBytes(storedBytes)}.
			{/if}
		</p>
	{/if}
</section>
