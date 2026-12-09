<script lang="ts">
	import { JUDGMENT_COLOR_VAR, JUDGMENT_GLYPH, type Judgment } from '#lib/analysis/metrics.ts';

	type Props = {
		/** Langkah partai dalam notasi SAN, urut dari langkah pertama putih. */
		moves: string[];
		/**
		 * Indeks langkah yang disorot, mis. posisi yang sedang dilihat di replay; `-1` untuk posisi
		 * awal. Bawaannya langkah terakhir.
		 */
		current?: number;
		/** Bila diisi, langkah bisa diketuk untuk melompat ke posisi sesudahnya (indeks langkah). */
		onselect?: (index: number) => void;
		/** Penilaian langkah (indeks langkah), mis. dari analisis; `''` atau kosong untuk langkah biasa. */
		marks?: readonly (Judgment | '')[];
	};

	let { moves, current, onselect, marks }: Props = $props();

	let scroller = $state<HTMLOListElement>();

	const active = $derived(current ?? moves.length - 1);

	/** Langkah dikelompokkan per nomor langkah: putih lalu hitam. */
	const pairs = $derived.by(() => {
		const result: { number: number; white: string; black?: string }[] = [];
		for (let i = 0; i < moves.length; i += 2) {
			result.push({ number: i / 2 + 1, white: moves[i], black: moves[i + 1] });
		}
		return result;
	});

	// Langkah yang disorot selalu terlihat: tanpa `current`, gulir ke ujung kanan setiap ada
	// langkah baru; dengan `current`, langkah itu ditaruh di tengah strip.
	$effect(() => {
		void moves.length;
		if (!scroller) return;
		if (current === undefined) {
			scroller.scrollTo({ left: scroller.scrollWidth });
			return;
		}
		const item = scroller.querySelector<HTMLElement>('[aria-current="step"]');
		const left = item ? item.offsetLeft - (scroller.clientWidth - item.offsetWidth) / 2 : 0;
		scroller.scrollTo({ left, behavior: 'smooth' });
	});
</script>

{#snippet mark(index: number)}
	{@const judgment = marks?.[index]}
	{#if judgment}
		<span
			style:color="var({JUDGMENT_COLOR_VAR[judgment]})"
			class="ps-px font-bold"
			aria-label={judgment}
		>
			{JUDGMENT_GLYPH[judgment]}
		</span>
	{/if}
{/snippet}

{#snippet ply(san: string, index: number)}
	{@const highlighted = index === active}
	{@const classes = `rounded px-1 ${highlighted ? 'bg-accent-soft font-semibold text-fg' : ''}`}
	{#if onselect}
		<button
			type="button"
			onclick={() => onselect(index)}
			class="{classes} {highlighted ? '' : 'hover:bg-surface-raised'}"
			aria-current={highlighted ? 'step' : undefined}
		>
			{san}{@render mark(index)}
		</button>
	{:else}
		<span class={classes} aria-current={highlighted ? 'step' : undefined}>
			{san}{@render mark(index)}
		</span>
	{/if}
{/snippet}

<!--
	Daftar langkah satu baris ala Lichess. Tanpa `onselect` hanya untuk dibaca; dengan `onselect`
	(replay) tiap langkah bisa diketuk untuk melompat ke posisinya.
-->
<ol
	bind:this={scroller}
	aria-label="Daftar langkah"
	class="relative -mx-4 flex h-8 shrink-0 [scrollbar-width:none] items-center gap-2 overflow-x-auto px-4 text-sm whitespace-nowrap tabular-nums"
>
	{#each pairs as pair (pair.number)}
		<li class="flex items-center">
			<span class="pe-0.5 text-fg-muted">{pair.number}.</span>
			{@render ply(pair.white, (pair.number - 1) * 2)}
			{#if pair.black}
				{@render ply(pair.black, (pair.number - 1) * 2 + 1)}
			{/if}
		</li>
	{:else}
		<li class="text-fg-muted">Belum ada langkah</li>
	{/each}
</ol>
