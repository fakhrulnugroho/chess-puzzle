<script lang="ts">
	type Props = {
		/** Langkah partai dalam notasi SAN, urut dari langkah pertama putih. */
		moves: string[];
	};

	let { moves }: Props = $props();

	let scroller = $state<HTMLOListElement>();

	/** Langkah dikelompokkan per nomor langkah: putih lalu hitam. */
	const pairs = $derived.by(() => {
		const result: { number: number; white: string; black?: string }[] = [];
		for (let i = 0; i < moves.length; i += 2) {
			result.push({ number: i / 2 + 1, white: moves[i], black: moves[i + 1] });
		}
		return result;
	});

	// Langkah terbaru selalu terlihat: gulir ke ujung kanan setiap ada langkah baru.
	$effect(() => {
		void moves.length;
		scroller?.scrollTo({ left: scroller.scrollWidth });
	});
</script>

{#snippet ply(san: string, index: number)}
	<span
		class="rounded px-1 {index === moves.length - 1 ? 'bg-accent-soft font-semibold text-fg' : ''}"
		aria-current={index === moves.length - 1 ? 'step' : undefined}
	>
		{san}
	</span>
{/snippet}

<!-- Daftar langkah satu baris ala Lichess; hanya untuk dibaca, tidak memundurkan posisi. -->
<ol
	bind:this={scroller}
	aria-label="Daftar langkah"
	class="-mx-4 flex h-8 shrink-0 [scrollbar-width:none] items-center gap-2 overflow-x-auto px-4 text-sm whitespace-nowrap tabular-nums"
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
