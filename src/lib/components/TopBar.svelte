<script lang="ts">
	import { resolve } from '$app/paths';
	import type { RouteId } from '$app/types';
	import { ArrowLeft } from '@lucide/svelte';
	import SoundToggle from './SoundToggle.svelte';

	type Props = {
		/** Judul halaman; dirender sebagai `h1`. */
		title: string;
		/** Teks kecil di atas judul, mis. nama koleksi atau "Sesi 3 · Puzzle 5 dari 50". */
		eyebrow?: string;
		/** Rute tombol kembali; rute statis tanpa parameter. */
		back: RouteId;
		/** Query yang ditempel ke rute kembali, termasuk `?`, mis. `?sesi=…`. */
		backQuery?: string;
		backLabel: string;
	};

	let { title, eyebrow, back, backQuery = '', backLabel }: Props = $props();
</script>

<!--
	Header kontekstual halaman turunan, menggantikan header brand AppShell lewat useShellChrome.
	Ukurannya sama dengan header brand agar offset sticky (--app-header-h) tetap berlaku.
-->
<header
	class="sticky top-0 z-40 border-b border-border bg-surface/90 pt-safe px-safe backdrop-blur-md app-chrome"
>
	<div class="flex h-(--app-header-h) items-center gap-1 px-2">
		<a
			href="{resolve(back)}{backQuery}"
			aria-label={backLabel}
			class="flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg"
		>
			<ArrowLeft class="size-5" aria-hidden="true" />
		</a>
		<div class="min-w-0 flex-1 pe-2">
			{#if eyebrow}
				<p class="truncate text-xs font-medium text-fg-muted">{eyebrow}</p>
			{/if}
			<h1 class="truncate leading-tight font-semibold">{title}</h1>
		</div>
		<SoundToggle />
	</div>
</header>
