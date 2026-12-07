<script lang="ts">
	import { resolve } from '$app/paths';
	import { Play } from '@lucide/svelte';
	import { practiceApi } from '#lib/api/client.ts';
	import { runSessionRef, type PracticeRun } from '#lib/api/practice.ts';
	import { formatSessionRef, humanizeSlug } from '#lib/api/puzzle.ts';
	import { runProgress } from '#lib/practice/flow.ts';
	import { bandShortName } from '#lib/puzzle/band.ts';

	type Props = {
		/** Dipanggil sekali sesudah cek run aktif: run-nya, atau `null` bila tidak ada atau gagal. */
		onresolve?: (run: PracticeRun | null) => void;
		/**
		 * Nama koleksi untuk ditampilkan, mengikuti nama di katalog sesi. Kosong atau tidak
		 * cocok dengan koleksi run: nama disusun dari slug.
		 */
		collectionName?: (run: PracticeRun) => string | undefined;
	};

	let { onresolve, collectionName }: Props = $props();

	let run = $state.raw<PracticeRun | null>(null);

	const progress = $derived(run ? runProgress(run.summary) : null);

	// Kartu ini pelengkap: tanpa run aktif atau saat data perangkat gagal dibaca ia tidak tampil.
	$effect(() => {
		let cancelled = false;
		practiceApi
			.getActive()
			.then((active) => {
				if (cancelled) return;
				run = active && active.status === 'running' ? active : null;
				onresolve?.(run);
			})
			.catch(() => {
				if (!cancelled) onresolve?.(null);
			});
		return () => {
			cancelled = true;
		};
	});
</script>

{#if run && progress}
	<div class="flex flex-col gap-3 rounded-xl border border-accent bg-surface-raised p-4">
		<div class="min-w-0">
			<!-- Nomor sesi di baris sendiri agar tidak ikut terpotong saat nama koleksi panjang. -->
			<p class="text-sm text-fg-muted">
				Latihan berjalan · {bandShortName(run.band)} · Sesi {run.session_number}
			</p>
			<p class="mt-0.5 line-clamp-2 font-semibold">
				{collectionName?.(run) ?? humanizeSlug(run.collection)}
			</p>
		</div>
		<div class="flex flex-col gap-1.5">
			<div
				class="h-1.5 overflow-hidden rounded-full bg-border"
				role="progressbar"
				aria-label="Progres latihan"
				aria-valuemin={0}
				aria-valuemax={progress.total}
				aria-valuenow={progress.answered}
			>
				<div class="h-full rounded-full bg-accent" style:width="{progress.ratio * 100}%"></div>
			</div>
			<p class="text-sm text-fg-muted">
				{progress.answered} dari {progress.total} puzzle dijawab
			</p>
		</div>
		<a
			href="{resolve('/puzzle/latihan')}?sesi={encodeURIComponent(
				formatSessionRef(runSessionRef(run))
			)}"
			class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
		>
			<Play class="size-4" aria-hidden="true" />
			<span>Lanjutkan latihan</span>
		</a>
	</div>
{/if}
