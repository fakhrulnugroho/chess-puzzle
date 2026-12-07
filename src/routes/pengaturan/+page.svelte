<script lang="ts">
	import { resolve } from '$app/paths';
	import { LoaderCircle, Trash2 } from '@lucide/svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import { puzzleDb } from '#lib/storage/db.ts';
	import { resetDeviceData, type ResetPart } from '#lib/storage/reset.ts';

	useShellChrome(() => ({ header: topBar }));

	let dialog = $state<HTMLDialogElement>();
	let resetting = $state(false);
	/** Bagian yang gagal dihapus pada percobaan terakhir. */
	let failed = $state.raw<ResetPart[]>([]);

	const PART_LABELS: Record<ResetPart, string> = {
		progress: 'riwayat latihan dan Puzzle Rush',
		downloads: 'level dan engine Maia yang diunduh',
		settings: 'pengaturan'
	};

	function openDialog() {
		failed = [];
		dialog?.showModal();
	}

	/** localStorage bila bisa diakses; browser bisa menolaknya (mis. mode privat). */
	function deviceStorage(): Storage | null {
		try {
			return localStorage;
		} catch {
			return null;
		}
	}

	async function reset() {
		if (resetting) return;
		resetting = true;
		failed = [];
		const result = await resetDeviceData({
			db: puzzleDb,
			caches: typeof caches === 'undefined' ? undefined : caches,
			storage: deviceStorage()
		});
		if (result.failed.length === 0) {
			// Muat ulang penuh: beberapa modul masih menyimpan salinan data lama di memori.
			location.replace(resolve('/'));
			return;
		}
		failed = result.failed;
		resetting = false;
	}
</script>

<svelte:head>
	<title>Pengaturan · Chess Puzzle</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title="Pengaturan" back="/" backLabel="Kembali ke beranda" />
{/snippet}

<section class="flex flex-col gap-3" aria-labelledby="data-title">
	<h2 id="data-title" class="font-semibold">Data di perangkat</h2>
	<div class="flex flex-col gap-4 rounded-xl border border-border bg-surface-raised p-4">
		<div class="flex flex-col gap-2 text-sm">
			<p>Semua data aplikasi hanya tersimpan di perangkat ini. Hapus semua data akan menghapus:</p>
			<ul class="list-disc ps-5 text-fg-muted">
				<li>riwayat latihan, termasuk sesi yang sedang berjalan</li>
				<li>riwayat Puzzle Rush, termasuk run yang sedang dimainkan</li>
				<li>partai melawan Maia yang sedang berjalan</li>
				<li>level dan engine Maia yang diunduh untuk offline</li>
				<li>level pilihan dan pengaturan suara</li>
			</ul>
		</div>
		<button
			type="button"
			onclick={openDialog}
			class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger px-4 text-sm font-semibold text-danger transition-opacity active:opacity-80"
		>
			<Trash2 class="size-4" aria-hidden="true" />
			<span>Hapus semua data</span>
		</button>
	</div>
</section>

<!-- Selama menghapus, dialog tidak bisa ditutup (Escape dicegah lewat oncancel). -->
<dialog
	bind:this={dialog}
	oncancel={(event) => {
		if (resetting) event.preventDefault();
	}}
	aria-labelledby="reset-title"
	aria-describedby="reset-desc"
	class="m-auto w-[min(100%-2rem,20rem)] rounded-xl border border-border bg-surface-raised p-4 text-fg shadow-lg backdrop:bg-black/40"
>
	<h2 id="reset-title" class="font-semibold">Hapus semua data?</h2>
	<p id="reset-desc" class="mt-2 text-sm text-fg-muted">
		Progres latihan, riwayat Puzzle Rush, partai Maia, serta level dan engine Maia yang diunduh akan
		dihapus dari perangkat ini. Data yang sudah dihapus tidak bisa dipulihkan.
	</p>
	{#if failed.length > 0}
		<p role="alert" class="mt-3 text-sm text-danger">
			Gagal menghapus {failed.map((part) => PART_LABELS[part]).join(', ')}. Coba lagi.
		</p>
	{/if}
	<div class="mt-4 flex flex-col gap-2">
		<button
			type="button"
			onclick={reset}
			disabled={resetting}
			class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-danger px-4 text-sm font-semibold text-danger-fg transition-opacity active:opacity-80 disabled:opacity-60"
		>
			{#if resetting}
				<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
				<span>Menghapus…</span>
			{:else}
				<span>Hapus semua data</span>
			{/if}
		</button>
		<button
			type="button"
			onclick={() => dialog?.close()}
			disabled={resetting}
			class="flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface text-sm font-medium transition-opacity active:opacity-80 disabled:opacity-60"
		>
			Batal
		</button>
	</div>
</dialog>
