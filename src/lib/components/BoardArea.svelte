<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		/** Papan, atau placeholder-nya. Wadahnya persegi dan `relative` (untuk PromotionDialog). */
		children: Snippet;
		/** Elemen tepat di atas papan, mis. jam lawan. */
		above?: Snippet;
		/** Elemen tepat di bawah papan, mis. jam pemain. */
		below?: Snippet;
		/** Tinggi total `above` dan `below` beserta jaraknya, sebagai panjang CSS. */
		reserve?: string;
		/**
		 * Papan selebar layar, menembus padding samping kolom (`px-4` di AppShell) agar petaknya
		 * lebih besar. `above` dan `below` tetap memakai padding itu.
		 */
		bleed?: boolean;
		/** Pusatkan papan secara vertikal di sisa tinggi, bukan menempel ke atas. */
		center?: boolean;
	};

	let { children, above, below, reserve = '0px', bleed = false, center = false }: Props = $props();
</script>

<!--
	Mengisi sisa tinggi kolom (induknya harus flex kolom) dan memuat papan persegi terbesar yang
	muat, sehingga kontrol di bawahnya selalu terlihat tanpa scroll. Papan tidak lebih kecil dari
	15rem; bila sisa tinggi tidak cukup, halaman bisa digulir.
	Sengaja `grow basis-0`, bukan `flex-1`: dengan flex-basis 0% Chrome menghitung `cqh` = 0.
-->
<div
	class="[container-type:size] flex grow basis-0 flex-col {center ? 'justify-center' : ''} {bleed
		? '-mx-4'
		: ''}"
	style:min-height="calc(15rem + {reserve})"
>
	<div class="mx-auto flex flex-col gap-2" style:width="min(100cqw, 100cqh - {reserve})">
		{#if above}
			<div class={bleed ? 'px-4' : ''}>{@render above()}</div>
		{/if}
		<div class="relative aspect-square w-full">
			{@render children()}
		</div>
		{#if below}
			<div class={bleed ? 'px-4' : ''}>{@render below()}</div>
		{/if}
	</div>
</div>
