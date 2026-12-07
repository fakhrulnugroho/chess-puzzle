<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { browser } from '$app/env';
	import AppShell from '#lib/components/AppShell.svelte';
	import { ShellChrome, setShellChrome } from '#lib/shell.svelte.ts';
	import { install } from '#lib/install.svelte.ts';
	import { feedback } from '#lib/sound.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	/** Kunci token login dari versi lama yang masih memakai server; sudah tidak dipakai. */
	const LEGACY_AUTH_KEY = 'chess-coach:auth';

	// Header dan bottom nav AppShell bisa diatur halaman lewat useShellChrome.
	const chrome = setShellChrome(new ShellChrome());

	// Halaman baru dirender sesudah terpasang di browser, jadi HTML prerender-nya kosong dan state
	// perangkat (install, suara) sudah terbaca sebelum isi tampil, tanpa menggeser tata letak.
	let ready = $state(false);
	onMount(() => {
		try {
			localStorage.removeItem(LEGACY_AUTH_KEY);
		} catch {
			// localStorage bisa ditolak browser; token lama hanya sisa data, tidak berbahaya.
		}
		// Sebelum halaman dirender, agar ajakan install langsung tampil tanpa menggeser isi.
		install.init();
		feedback.init();
		ready = true;
	});
</script>

<svelte:head>
	<title>Chess Puzzle</title>
</svelte:head>

<AppShell>
	{#if ready}
		{@render children()}
	{/if}
</AppShell>

<!-- Registrasi service worker hanya di browser; modul virtual PWA tidak boleh ikut prerender. -->
{#if browser}
	{#await import('#lib/components/ReloadPrompt.svelte') then { default: ReloadPrompt }}
		<ReloadPrompt aboveNav={chrome.nav} />
	{/await}
{/if}
