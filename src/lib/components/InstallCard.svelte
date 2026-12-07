<script lang="ts">
	import { Download, X } from '@lucide/svelte';
	import { install } from '#lib/install.svelte.ts';

	// Ajakan sekali di Beranda. Sesudah ditutup, install tetap tersedia lewat tombol di header.
</script>

{#if install.available && !install.cardDismissed}
	<div
		class="flex items-center gap-3 rounded-xl border border-border bg-surface-raised py-2 ps-4 pe-2"
	>
		<Download class="size-5 shrink-0 text-accent" aria-hidden="true" />
		<div class="min-w-0 flex-1">
			<p class="font-semibold">Pasang di layar utama</p>
			<p class="text-sm text-fg-muted">Buka lebih cepat, layar penuh, tetap jalan offline.</p>
		</div>
		<button
			type="button"
			onclick={() => install.request()}
			class="min-h-11 shrink-0 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
		>
			Pasang
		</button>
		<button
			type="button"
			onclick={() => install.dismissCard()}
			aria-label="Tutup ajakan pasang"
			class="flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted"
		>
			<X class="size-5" aria-hidden="true" />
		</button>
	</div>
{/if}
