<script lang="ts">
	import { Download, RotateCw } from '@lucide/svelte';
	import { MODEL_BYTES } from '#lib/maia/config.ts';
	import type { MaiaModel } from '#lib/maia/model.svelte.ts';

	/** Perkiraan ukuran runtime onnxruntime (.wasm) yang ikut diunduh pertama kali. */
	const RUNTIME_BYTES = 15_000_000;
	const MB = 1_000_000;

	let { model }: { model: MaiaModel } = $props();

	const progressPercent = $derived(
		model.progress
			? Math.min(100, Math.round((model.progress.received / model.progress.total) * 100))
			: 0
	);
</script>

<!-- Persiapan model Maia: tampil selama model belum siap. -->
{#if model.state !== 'ready'}
	<div class="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4">
		<h2 class="font-semibold">Engine Maia</h2>

		{#if model.state === 'checking'}
			<p class="text-sm text-fg-muted">Memeriksa model di perangkat…</p>
		{:else if model.state === 'idle' || model.state === 'error'}
			{#if model.state === 'error'}
				<p role="alert" class="text-sm text-accent">Gagal memuat Maia: {model.error}</p>
			{/if}
			<p class="text-sm text-fg-muted">
				Maia berjalan di perangkat ini. Unduhan pertama ±{Math.round(
					(MODEL_BYTES + RUNTIME_BYTES) / MB
				)} MB, sesudah itu bisa dimainkan offline.
			</p>
			<button
				type="button"
				onclick={() => model.load()}
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
			>
				{#if model.state === 'error'}
					<RotateCw class="size-4" aria-hidden="true" />
					<span>Coba lagi</span>
				{:else}
					<Download class="size-4" aria-hidden="true" />
					<span>Unduh Maia</span>
				{/if}
			</button>
		{:else}
			<div
				class="h-2 overflow-hidden rounded-full bg-border"
				role="progressbar"
				aria-label="Progres unduhan Maia"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={progressPercent}
			>
				<div class="h-full bg-accent transition-[width]" style:width="{progressPercent}%"></div>
			</div>
			<p class="text-sm text-fg-muted">
				{#if model.progress}
					{(model.progress.received / MB).toFixed(1)} / {(model.progress.total / MB).toFixed(1)} MB
				{:else}
					Menyiapkan Maia…
				{/if}
			</p>
		{/if}
	</div>
{/if}
