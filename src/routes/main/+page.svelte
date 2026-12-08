<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import type { Color } from 'chessground/types';
	import { resolve } from '$app/paths';
	import { ArrowUpDown, RotateCcw, Trophy } from '@lucide/svelte';
	import MaiaGame from '#lib/components/MaiaGame.svelte';
	import MaiaModelPanel from '#lib/components/MaiaModelPanel.svelte';
	import MaiaSetup from '#lib/components/MaiaSetup.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import {
		SAVED_GAME_KEY,
		createGame,
		restoreGame,
		serializeGame,
		type GameSettings,
		type GameState
	} from '#lib/chess/saved-game.ts';
	import { timeControlLabel, type TimeControl } from '#lib/chess/clock.ts';
	import { MaiaModel } from '#lib/maia/model.svelte.ts';
	import { DEFAULT_LEVEL } from '#lib/maia/play.ts';

	const model = new MaiaModel();

	/** Partai awal yang sedang dimainkan; `null` saat panel partai baru tampil. */
	let game = $state.raw<GameState | null>(null);
	/** Naik setiap partai berganti, agar `MaiaGame` dibuat ulang. */
	let gameKey = $state(0);
	const settings = $derived<GameSettings | null>(game?.settings ?? null);
	/** Level dan time control partai terakhir, dipakai sebagai pilihan awal panel partai baru. */
	let lastElo = $state(DEFAULT_LEVEL);
	let lastTimeControl = $state.raw<TimeControl | null>(null);
	let orientation = $state<Color>('white');
	let newGameDialog = $state<HTMLDialogElement>();

	const gameLabel = $derived(
		settings
			? `Maia ${settings.elo} · kamu ${settings.playerColor === 'white' ? 'putih' : 'hitam'} · ${timeControlLabel(settings.timeControl)}`
			: ''
	);

	// Selama ada partai: mode fokus, dengan TopBar sebagai jalan keluar. Partai tetap tersimpan
	// (dan jamnya tetap berjalan) saat halaman ditinggal.
	useShellChrome(() => ({ header: settings ? topBar : null, nav: !settings }));

	onMount(() => {
		const restored = restoreGame(readSaved());
		if (restored) show(restored);
		void model.prepare();
	});

	onDestroy(() => model.terminate());

	function readSaved(): string | null {
		try {
			return localStorage.getItem(SAVED_GAME_KEY);
		} catch {
			return null;
		}
	}

	function writeSaved(value: string | null) {
		// Penyimpanan bisa ditolak (mis. mode privat); partai tetap jalan tanpa disimpan.
		try {
			if (value === null) localStorage.removeItem(SAVED_GAME_KEY);
			else localStorage.setItem(SAVED_GAME_KEY, value);
		} catch {
			// abaikan
		}
	}

	function saveGame(state: GameState) {
		writeSaved(serializeGame(state));
	}

	function show(next: GameState) {
		game = next;
		gameKey++;
		lastElo = next.settings.elo;
		lastTimeControl = next.settings.timeControl;
		orientation = next.settings.playerColor;
	}

	function startGame(next: GameSettings) {
		show(createGame(next));
	}

	/** Partai yang sedang berjalan perlu dikonfirmasi dulu karena akan hilang. */
	function newGame(inProgress: boolean) {
		if (inProgress) newGameDialog?.showModal();
		else resetGame();
	}

	function confirmNewGame() {
		newGameDialog?.close();
		resetGame();
	}

	function resetGame() {
		// Partai dilepas lebih dulu agar papan kosong tidak ikut tersimpan.
		game = null;
		writeSaved(null);
	}

	/** Tombol bar aksi di dasar layar bermain. */
	const barButton =
		'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-medium text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg active:opacity-80';

	function flipBoard() {
		orientation = orientation === 'white' ? 'black' : 'white';
	}
</script>

<svelte:head>
	<title>Lawan Maia · Skaq+</title>
</svelte:head>

{#snippet topBar()}
	<TopBar title="Lawan Maia" eyebrow={gameLabel} back="/" backLabel="Beranda" />
{/snippet}

{#if game}
	{#key gameKey}
		<MaiaGame {model} {game} bind:orientation onsave={saveGame}>
			{#snippet actions({ gameOver, moveCount })}
				<!-- Bar aksi ala Lichess: ikon dengan label kecil. -->
				<div class="grid grid-cols-2 gap-2">
					<button type="button" onclick={flipBoard} class={barButton}>
						<ArrowUpDown class="size-5" aria-hidden="true" />
						<span>Balik papan</span>
					</button>
					<!-- Selama partai berjalan aksi ini merusak, jadi tidak ditonjolkan; sesudah selesai jadi aksi utama. -->
					<button
						type="button"
						onclick={() => newGame(moveCount > 0 && !gameOver)}
						class={gameOver
							? 'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg bg-accent text-xs font-semibold text-accent-fg transition-opacity active:opacity-80'
							: barButton}
					>
						<RotateCcw class="size-5" aria-hidden="true" />
						<span>{gameOver ? 'Partai baru' : 'Baru'}</span>
					</button>
				</div>
			{/snippet}
		</MaiaGame>
	{/key}

	<dialog
		bind:this={newGameDialog}
		aria-labelledby="new-game-title"
		class="m-auto w-[min(100%-2rem,20rem)] rounded-xl border border-border bg-surface-raised p-4 text-fg shadow-lg backdrop:bg-black/40"
	>
		<h2 id="new-game-title" class="font-semibold">Mulai partai baru?</h2>
		<p class="mt-1 text-sm text-fg-muted">Partai yang sedang berjalan akan hilang.</p>
		<form method="dialog" class="mt-4 grid grid-cols-2 gap-2">
			<button
				class="flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface text-sm font-medium transition-opacity active:opacity-80"
			>
				Batal
			</button>
			<button
				type="button"
				onclick={confirmNewGame}
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
			>
				<RotateCcw class="size-4" aria-hidden="true" />
				<span>Mulai baru</span>
			</button>
		</form>
	</dialog>
{:else}
	<!-- Persiapan partai: tanpa pratinjau papan agar tombol Mulai muat di layar 360×640. -->
	<section class="flex flex-col gap-6">
		<!-- Ranked di baris judul, agar tombol Mulai tetap muat di layar 360×640. -->
		<div class="flex items-center justify-between gap-3">
			<h1 class="text-2xl font-bold tracking-tight">Lawan Maia</h1>
			<a
				href={resolve('/main/ranked')}
				class="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface-raised px-3 text-sm font-semibold transition-opacity active:opacity-80"
			>
				<Trophy class="size-4 text-accent" aria-hidden="true" />
				<span>Ranked</span>
			</a>
		</div>

		<MaiaModelPanel {model} />

		{#if model.state === 'ready'}
			<MaiaSetup initialElo={lastElo} initialTimeControl={lastTimeControl} onstart={startGame} />
		{/if}
	</section>
{/if}
