<script lang="ts">
	import { resolve } from '$app/paths';
	import { onDestroy, onMount } from 'svelte';
	import type { Color } from 'chessground/types';
	import { ArrowUpDown, ChevronRight, History, RotateCcw } from '@lucide/svelte';
	import CopyPgnButton from '#lib/components/CopyPgnButton.svelte';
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
	import { maiaGamesApi } from '#lib/api/client.ts';
	import { timeControlLabel, type TimeControl } from '#lib/chess/clock.ts';
	import { maiaGamePgn, maiaGameRequest } from '#lib/maia/games.ts';
	import { MaiaModel } from '#lib/maia/model.svelte.ts';
	import { DEFAULT_LEVEL, maiaOpponentLabel } from '#lib/maia/play.ts';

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
	/** PGN partai yang sudah selesai, untuk tombol Salin PGN. */
	let pgn = $state<string | null>(null);
	/** Partai yang selesai gagal dicatat ke riwayat perangkat. */
	let recordFailed = $state(false);

	const opponentLabel = $derived(settings ? maiaOpponentLabel(settings.elo) : '');

	const gameLabel = $derived(
		settings
			? `${opponentLabel} · kamu ${settings.playerColor === 'white' ? 'putih' : 'hitam'} · ${timeControlLabel(settings.timeControl)}`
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
		pgn = null;
		recordFailed = false;
		gameKey++;
		lastElo = next.settings.elo;
		lastTimeControl = next.settings.timeControl;
		orientation = next.settings.playerColor;
	}

	/**
	 * Partai selesai di papan atau karena waktu: catat ke riwayat beserta PGN-nya. Partai yang
	 * selesai tetap tersimpan di localStorage sampai partai baru dimulai, dan `onover` dipanggil
	 * lagi saat dipulihkan, jadi pencatatan yang gagal dicoba ulang saat halaman dibuka lagi;
	 * pencatatan ulang partai yang sama tidak membuat record ganda.
	 */
	function over(finished: GameState) {
		const request = maiaGameRequest(finished, Date.now());
		if (!request) return;
		pgn = maiaGamePgn(request);
		maiaGamesApi.record(request).catch(() => {
			if (game?.id === request.client_game_id) recordFailed = true;
		});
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
		pgn = null;
		recordFailed = false;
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
		<MaiaGame {model} {game} {opponentLabel} bind:orientation onsave={saveGame} onover={over}>
			{#snippet actions({ gameOver, moveCount })}
				{#if gameOver && recordFailed}
					<p class="text-center text-xs text-fg-muted">
						Partai gagal disimpan ke riwayat; dicoba lagi saat halaman ini dibuka.
					</p>
				{/if}
				<!-- Bar aksi ala Lichess: ikon dengan label kecil. -->
				<div class="grid {gameOver && pgn ? 'grid-cols-3' : 'grid-cols-2'} gap-2">
					<button type="button" onclick={flipBoard} class={barButton}>
						<ArrowUpDown class="size-5" aria-hidden="true" />
						<span>Balik papan</span>
					</button>
					{#if gameOver && pgn}
						<CopyPgnButton {pgn} class={barButton} />
					{/if}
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
		<h1 class="text-2xl font-bold tracking-tight">Lawan Maia</h1>

		<MaiaModelPanel {model} />

		{#if model.state === 'ready'}
			<MaiaSetup initialElo={lastElo} initialTimeControl={lastTimeControl} onstart={startGame} />
		{/if}

		<a
			href={resolve('/main/riwayat')}
			class="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 transition-colors hover:bg-surface active:bg-surface"
		>
			<History class="size-5 shrink-0 text-fg-muted" aria-hidden="true" />
			<span class="min-w-0 flex-1 font-medium">Riwayat partai</span>
			<ChevronRight class="size-4 shrink-0 text-fg-muted" aria-hidden="true" />
		</a>
	</section>
{/if}
