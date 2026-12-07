<script lang="ts">
	import type { Snippet } from 'svelte';
	import { LOW_TIME_MS, formatClock } from '#lib/chess/clock.ts';

	type Props = {
		/** Nama pihak, mis. "Kamu" atau "Maia 1500". */
		label: string;
		/** Sisa waktu dalam milidetik; `null` untuk partai tanpa batas waktu (jam tidak tampil). */
		ms: number | null;
		/** Benar bila giliran pihak ini (jam pihak ini sedang berjalan). */
		active: boolean;
		/** Keterangan singkat di samping nama, mis. "Giliranmu" atau "Skak! Giliranmu". */
		status?: string;
		/** Tonjolkan keterangan, mis. saat raja kena skak. */
		alert?: boolean;
		/** Baris kedua di bawah nama, mis. bidak yang sudah dimakan. */
		detail?: Snippet;
		/**
		 * Baris setinggi isinya, bukan setinggi target sentuh (44 px). Untuk baris tanpa jam yang
		 * tidak bisa diketuk, mis. di replay, agar papan mendapat tinggi lebih.
		 */
		compact?: boolean;
	};

	let { label, ms, active, status = '', alert = false, detail, compact = false }: Props = $props();

	const low = $derived(ms !== null && ms < LOW_TIME_MS);
	// Waktu menipis pada jam yang sedang berjalan: blok jam berdenyut.
	const urgent = $derived(low && active);
</script>

<!--
	Baris pemain ala Lichess: nama dan keterangan di kiri tanpa kartu, jam sebagai blok sendiri di
	kanan. Giliran ditandai blok jam yang berwarna aksen; tanpa jam, titik aksen di depan nama.
-->
<div class="flex {compact ? 'min-h-5' : 'min-h-11'} items-center justify-between gap-3">
	<div class="flex min-w-0 flex-col">
		<p class="flex min-w-0 items-center text-sm leading-5">
			{#if active && ms === null}
				<span class="me-1.5 size-2 shrink-0 rounded-full bg-accent" aria-hidden="true"></span>
			{/if}
			<span class="truncate">
				<span class="font-semibold">{label}</span>
				{#if status}
					<span class={alert ? 'font-semibold text-accent' : 'text-fg-muted'}>· {status}</span>
				{/if}
			</span>
		</p>
		{@render detail?.()}
	</div>
	{#if ms !== null}
		<span
			role="timer"
			aria-label="Sisa waktu {label}"
			class="min-w-22 shrink-0 rounded-lg border px-3 py-0.5 text-right text-2xl leading-9 font-semibold tabular-nums {active
				? 'border-accent bg-accent text-accent-fg'
				: low
					? 'border-border bg-surface-raised text-accent'
					: 'border-border bg-surface-raised text-fg-muted'} {urgent ? 'animate-pulse' : ''}"
		>
			{formatClock(ms)}
		</span>
	{/if}
</div>
