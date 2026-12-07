<script lang="ts">
	import type { Snippet } from 'svelte';
	import { asset, resolve } from '$app/paths';
	import { Download, Settings } from '@lucide/svelte';
	import { install } from '#lib/install.svelte.ts';
	import { getShellChrome } from '#lib/shell.svelte.ts';
	import BottomNav from './BottomNav.svelte';
	import InstallGuide from './InstallGuide.svelte';
	import SoundToggle from './SoundToggle.svelte';

	let { children }: { children: Snippet } = $props();

	const chrome = getShellChrome();
	const header = $derived(chrome.header);
	const showNav = $derived(chrome.nav);
</script>

<!-- Satu kolom sempit di semua ukuran layar; di layar lebar diberi garis tepi seperti bingkai. -->
<div class="app-column flex min-h-full flex-col overflow-x-clip md:border-x md:border-border">
	{#if header}
		{@render header()}
	{:else}
		<header
			class="sticky top-0 z-40 border-b border-border bg-surface/90 pt-safe px-safe backdrop-blur-md app-chrome"
		>
			<div class="flex h-(--app-header-h) items-center justify-between gap-4 ps-4 pe-2">
				<a
					href={resolve('/')}
					class="flex min-h-11 items-center gap-2 font-semibold tracking-tight"
				>
					<img src={asset('icon.svg')} alt="" class="size-7" />
					<span>Chess Puzzle</span>
				</a>

				<div class="flex items-center">
					<SoundToggle />
					<a
						href={resolve('/pengaturan')}
						aria-label="Pengaturan"
						title="Pengaturan"
						class="flex size-11 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg"
					>
						<Settings class="size-5" aria-hidden="true" />
					</a>
					{#if install.available}
						<button
							type="button"
							onclick={() => install.request()}
							aria-label="Pasang di layar utama"
							title="Pasang di layar utama"
							class="flex size-11 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg"
						>
							<Download class="size-5" aria-hidden="true" />
						</button>
					{/if}
				</div>
			</div>
		</header>
	{/if}

	<!--
		Ruang bawah = tinggi bottom nav + home indicator, agar konten tidak tertutup. Tanpa nav (layar
		bermain) cukup 0.5rem agar kontrol di dasar layar tidak menyisakan ruang kosong.
	-->
	<main
		class="flex flex-1 flex-col px-safe {showNav
			? 'pb-[calc(var(--app-nav-h)+env(safe-area-inset-bottom)+1.5rem)]'
			: 'pb-[calc(env(safe-area-inset-bottom)+0.5rem)]'}"
	>
		<!-- Flex kolom agar layar bermain bisa mengisi sisa tinggi layar (lihat BoardArea). -->
		<div class="flex flex-1 flex-col px-4 {header ? 'pt-4' : 'pt-6'}">
			{@render children()}
		</div>
	</main>

	{#if showNav}
		<BottomNav />
	{/if}

	<InstallGuide />
</div>
