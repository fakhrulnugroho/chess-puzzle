<script lang="ts">
	import { Check, Copy } from '@lucide/svelte';
	import { onDestroy } from 'svelte';

	type Props = {
		pgn: string;
		/** Kelas tombol; tampilannya mengikuti tempat tombol dipasang. */
		class?: string;
		/** Hanya ikon, dengan label untuk pembaca layar. */
		compact?: boolean;
	};

	let { pgn, class: className = '', compact = false }: Props = $props();

	/** Lama tanda "Tersalin" sebelum tombol kembali seperti semula. */
	const FEEDBACK_MS = 2_000;

	let copyState = $state<'idle' | 'copied' | 'failed'>('idle');
	let timer: ReturnType<typeof setTimeout> | undefined;

	onDestroy(() => clearTimeout(timer));

	async function copy() {
		try {
			await navigator.clipboard.writeText(pgn);
			copyState = 'copied';
		} catch {
			// Clipboard ditolak (mis. izin browser atau bukan secure context).
			copyState = 'failed';
		}
		clearTimeout(timer);
		timer = setTimeout(() => (copyState = 'idle'), FEEDBACK_MS);
	}

	const label = $derived(
		copyState === 'copied' ? 'Tersalin' : copyState === 'failed' ? 'Gagal menyalin' : 'Salin PGN'
	);
</script>

<button
	type="button"
	onclick={copy}
	class={className}
	aria-label={compact ? label : undefined}
	title={compact ? label : undefined}
>
	{#if copyState === 'copied'}
		<Check class="size-5" aria-hidden="true" />
	{:else}
		<Copy class="size-5" aria-hidden="true" />
	{/if}
	{#if !compact}
		<span>{label}</span>
	{/if}
</button>
{#if compact}
	<span class="sr-only" aria-live="polite">{copyState === 'idle' ? '' : label}</span>
{/if}
