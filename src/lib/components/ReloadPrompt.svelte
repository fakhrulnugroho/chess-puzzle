<script lang="ts">
	import { useRegisterSW } from 'virtual:pwa-register/svelte';
	import { RefreshCw, WifiOff, X } from '@lucide/svelte';

	/** `true` bila bottom nav tampil, agar toast tidak menutupinya. */
	let { aboveNav }: { aboveNav: boolean } = $props();

	// Mendaftarkan service worker (injectRegister: false di vite.config.ts) dan memantau
	// apakah aplikasi sudah siap offline atau ada versi baru yang menunggu.
	const { needRefresh, offlineReady, updateServiceWorker } = useRegisterSW();

	function close() {
		needRefresh.set(false);
		offlineReady.set(false);
	}
</script>

{#if $needRefresh || $offlineReady}
	<div
		role="status"
		aria-live="polite"
		class="fixed inset-x-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-xl border border-border bg-surface-raised p-3 text-sm shadow-lg {aboveNav
			? 'bottom-[calc(var(--app-nav-h)+env(safe-area-inset-bottom)+0.75rem)]'
			: 'bottom-[calc(env(safe-area-inset-bottom)+0.75rem)]'}"
	>
		{#if $needRefresh}
			<RefreshCw class="size-5 shrink-0 text-accent" aria-hidden="true" />
			<p class="flex-1">Versi baru tersedia.</p>
			<button
				type="button"
				class="min-h-11 rounded-lg bg-accent px-3 font-medium text-accent-fg"
				onclick={() => updateServiceWorker()}
			>
				Muat ulang
			</button>
		{:else}
			<WifiOff class="size-5 shrink-0 text-accent" aria-hidden="true" />
			<p class="flex-1">Aplikasi siap dipakai offline.</p>
		{/if}
		<button
			type="button"
			aria-label="Tutup"
			class="flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted"
			onclick={close}
		>
			<X class="size-5" aria-hidden="true" />
		</button>
	</div>
{/if}
