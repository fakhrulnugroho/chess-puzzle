<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Color } from 'chessground/types';
	import {
		ArrowLeft,
		ArrowRight,
		ArrowUpDown,
		Flag,
		LoaderCircle,
		Play,
		RefreshCw,
		Trophy
	} from '@lucide/svelte';
	import CopyPgnButton from '#lib/components/CopyPgnButton.svelte';
	import MaiaGame from '#lib/components/MaiaGame.svelte';
	import ReviewPanel from '#lib/components/ReviewPanel.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { useShellChrome } from '#lib/shell.svelte.ts';
	import { rankedApi } from '#lib/api/client.ts';
	import type { RankedGameResponse } from '#lib/api/ranked.ts';
	import { createGame, type GameState } from '#lib/chess/saved-game.ts';
	import { timeControlLabel } from '#lib/chess/clock.ts';
	import { MaiaModel } from '#lib/maia/model.svelte.ts';
	import {
		endingRequest,
		RESULT_LABELS,
		rankedErrorMessage,
		rankedGameSettings,
		resignRequest
	} from '#lib/ranked/flow.ts';
	import { RankedError } from '#lib/ranked/local.ts';
	import { storedRankedPgn } from '#lib/ranked/pgn.ts';
	import { signedDelta } from '#lib/ranked/rating.ts';
	import { loadRankedGame, storeRankedGame, type RankedGameRecord } from '#lib/ranked/saved.ts';
	import { RANKED_STAGES, stageInfo } from '#lib/ranked/stages.ts';

	/** Pencatatan hasil game ke IndexedDB. */
	type Finish =
		| { kind: 'idle' }
		| { kind: 'saving' }
		| { kind: 'done'; response: RankedGameResponse }
		/** `retryable`: hasil masih tersimpan di perangkat dan bisa dicatat ulang lewat tombol. */
		| { kind: 'error'; message: string; retryable: boolean };

	const model = new MaiaModel();

	/** Game yang dibuka; partainya hanya dibaca saat `MaiaGame` dibuat. */
	let opened = $state.raw<RankedGameRecord | null>(null);
	/** Naik setiap game berganti, agar `MaiaGame` dibuat ulang. */
	let gameKey = $state(0);
	/**
	 * Salinan terbaru di perangkat; `null` sesudah hasilnya tercatat atau ditolak. Bukan $state:
	 * tidak tampil langsung di UI.
	 */
	let record: RankedGameRecord | null = null;
	/** Nama tahap game yang dibuka, untuk TopBar. */
	let stageName = $state('');
	let orientation = $state<Color>('white');
	let resigned = $state(false);
	let finish = $state.raw<Finish>({ kind: 'idle' });
	let starting = $state(false);
	let resignDialog = $state<HTMLDialogElement>();
	let destroyed = false;

	const gameLabel = $derived.by(() => {
		if (!opened) return '';
		const { elo, playerColor, timeControl } = opened.game.settings;
		const color = playerColor === 'white' ? 'putih' : 'hitam';
		return `Maia ${elo} · kamu ${color} · ${timeControlLabel(timeControl)}`;
	});

	// Layar bermain: mode fokus, dengan TopBar kembali ke Ranked.
	useShellChrome(() => ({ header: opened ? topBar : null, nav: false }));

	onMount(() => {
		const restored = loadRankedGame();
		if (!restored) {
			// Tidak ada game yang dimainkan di perangkat ini; pilih dari halaman Ranked.
			void goto(resolve('/main/ranked'), { replace: true });
			return;
		}
		open(restored);
		void loadStageName(restored.challengeId);
		void model.prepare();
		if (restored.pendingFinish) void submit();
	});

	onDestroy(() => {
		destroyed = true;
		model.terminate();
	});

	function open(next: RankedGameRecord) {
		record = next;
		opened = next;
		gameKey++;
		orientation = next.game.settings.playerColor;
		// Hanya pemain yang bisa menyerah, lewat tombol.
		resigned = next.pendingFinish?.termination === 'resign';
		finish = { kind: 'idle' };
	}

	async function loadStageName(challengeId: number) {
		try {
			const challenge = await rankedApi.get(challengeId);
			stageName = stageInfo(challenge.stage)?.name ?? '';
		} catch {
			// Nama tahap hanya hiasan TopBar.
		}
	}

	function save(game: GameState) {
		if (!record) return;
		record = { ...record, game };
		storeRankedGame(record);
	}

	/** Partai berakhir di papan atau karena waktu: tetapkan hasilnya lalu catat. */
	function over(game: GameState) {
		if (!record || record.pendingFinish) return;
		const body = endingRequest(game);
		if (!body) return;
		record = { ...record, game, pendingFinish: body };
		storeRankedGame(record);
		void submit();
	}

	function confirmResign() {
		resignDialog?.close();
		if (!record || record.pendingFinish) return;
		record = { ...record, pendingFinish: resignRequest(record.game) };
		storeRankedGame(record);
		// MaiaGame membekukan jam dan mengunci papan; hasil di atas tetap ikut tersimpan.
		resigned = true;
		void submit();
	}

	/** Catat hasil yang tersimpan di perangkat ke riwayat Ranked. */
	async function submit() {
		const pending = record;
		if (!pending?.pendingFinish) return;
		finish = { kind: 'saving' };
		try {
			const response = await rankedApi.finishGame(
				pending.challengeId,
				pending.gameNumber,
				pending.pendingFinish
			);
			if (destroyed) return;
			discard();
			finish = { kind: 'done', response };
		} catch (error) {
			if (destroyed) return;
			// Galat Ranked (tahap berakhir, hasil lain sudah tercatat, game tidak ada) tidak akan
			// berubah bila diulang; galat penyimpanan bisa.
			const final = error instanceof RankedError;
			if (final) discard();
			finish = { kind: 'error', message: rankedErrorMessage(error), retryable: !final };
		}
	}

	function discard() {
		record = null;
		storeRankedGame(null);
	}

	/** Catat game berikutnya di tahap yang sama lalu langsung mainkan. */
	async function nextGame(challengeId: number) {
		starting = true;
		try {
			const { game, challenge } = await rankedApi.startGame(challengeId);
			const settings = rankedGameSettings(challenge, game);
			if (!settings) throw new Error('Waktu tahap ini tidak didukung aplikasi.');
			const next: RankedGameRecord = {
				challengeId: challenge.id,
				gameNumber: game.game_number,
				game: createGame(settings),
				pendingFinish: null
			};
			storeRankedGame(next);
			open(next);
		} catch (error) {
			finish = { kind: 'error', message: rankedErrorMessage(error), retryable: false };
		} finally {
			starting = false;
		}
	}

	function flipBoard() {
		orientation = orientation === 'white' ? 'black' : 'white';
	}

	/** Kabar tahap yang baru lolos, beserta tahap yang terbuka sesudahnya. */
	function passedMessage(stage: string): string {
		const index = RANKED_STAGES.findIndex((info) => info.stage === stage);
		const passed = RANKED_STAGES[index]?.name ?? '';
		const unlocked = RANKED_STAGES[index + 1]?.name;
		return unlocked
			? `Tahap ${passed} lolos! Tahap ${unlocked} terbuka.`
			: `Tahap ${passed} lolos! Ranked tamat.`;
	}

	/** Tombol bar aksi di dasar layar bermain. */
	const barButton =
		'flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-medium text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg active:opacity-80';
	const primary =
		'flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80 disabled:opacity-60';
	/** Tombol ikon Salin PGN. */
	const copyIcon =
		'-mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface hover:text-fg active:opacity-80';
	const secondary =
		'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium transition-opacity active:opacity-80';
</script>

<svelte:head>
	<title>Ranked · Skaq+</title>
</svelte:head>

{#snippet topBar()}
	<TopBar
		title="{stageName ? `Tahap ${stageName}` : 'Ranked'} · Game #{opened?.gameNumber ?? ''}"
		eyebrow={gameLabel}
		back="/main/ranked"
		backLabel="Ranked"
	/>
{/snippet}

{#snippet backLink(primaryStyle: boolean)}
	<a href={resolve('/main/ranked')} class={primaryStyle ? primary : secondary}>
		<ArrowLeft class="size-4" aria-hidden="true" />
		<span>Kembali ke Ranked</span>
	</a>
{/snippet}

<!-- Hasil game: menyimpan, perubahan rating, atau galat. -->
{#snippet result()}
	{#if resigned}
		<p class="text-center font-semibold text-accent">Kamu menyerah, Maia menang.</p>
	{/if}

	{#if finish.kind === 'saving' || finish.kind === 'idle'}
		<p class="flex items-center justify-center gap-2 text-sm text-fg-muted" role="status">
			<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
			Menyimpan hasil…
		</p>
	{:else if finish.kind === 'done'}
		{@const { game, challenge } = finish.response}
		{@const pgn = storedRankedPgn(challenge, game)}
		<div class="flex flex-col gap-2 rounded-xl border border-border bg-surface-raised p-4">
			{#if game.result || pgn}
				<div class="-my-2 flex min-h-11 items-center justify-between gap-2">
					<p class="text-sm text-fg-muted">{game.result ? RESULT_LABELS[game.result] : ''}</p>
					{#if pgn}
						<CopyPgnButton {pgn} compact class={copyIcon} />
					{/if}
				</div>
			{/if}
			<p class="flex items-center gap-2 text-xl font-semibold tabular-nums">
				<span>{game.rating_before}</span>
				<ArrowRight class="size-5 text-fg-muted" aria-label="menjadi" />
				<span>{game.rating_after ?? game.rating_before}</span>
				{#if game.rating_delta !== null}
					<span class="text-base font-medium text-fg-muted">
						({signedDelta(game.rating_delta)})
					</span>
				{/if}
			</p>
			{#if challenge.status === 'completed'}
				<p class="flex items-center gap-2 font-semibold text-accent">
					<Trophy class="size-5 shrink-0" aria-hidden="true" />
					{passedMessage(challenge.stage)}
				</p>
			{:else}
				<p class="text-sm text-fg-muted tabular-nums">Target {challenge.target_rating}</p>
			{/if}
		</div>
		<!-- Review Stockfish berjalan otomatis; rating sudah final dan tidak menunggunya. Panel ikut
		     dihentikan saat game berikutnya dimulai atau layar ditutup. -->
		<ReviewPanel
			challengeId={challenge.id}
			gameNumber={game.game_number}
			moves={game.moves}
			playerColor={game.player_color}
			analysis={game.analysis}
			autoStart
		/>
		{#if challenge.status === 'active'}
			<div class="grid grid-cols-2 gap-2">
				{@render backLink(false)}
				<button
					type="button"
					disabled={starting || model.state !== 'ready'}
					onclick={() => nextGame(challenge.id)}
					class={primary}
				>
					{#if starting}
						<LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
					{:else}
						<Play class="size-4" aria-hidden="true" />
					{/if}
					<span>Game berikutnya</span>
				</button>
			</div>
		{:else}
			{@render backLink(true)}
		{/if}
	{:else}
		<div
			role="alert"
			class="flex flex-col gap-3 rounded-xl border border-accent bg-accent-soft p-3"
		>
			<p class="text-sm">{finish.message}</p>
			{#if finish.retryable}
				<button type="button" onclick={() => void submit()} class={secondary}>
					<RefreshCw class="size-4" aria-hidden="true" />
					Coba lagi
				</button>
			{/if}
		</div>
		{@render backLink(!finish.retryable)}
	{/if}
{/snippet}

{#if opened}
	{#key gameKey}
		<MaiaGame
			{model}
			game={opened.game}
			bind:orientation
			ended={resigned}
			onsave={save}
			onover={over}
		>
			{#snippet actions({ gameOver })}
				{#if gameOver}
					{@render result()}
				{:else}
					<!-- Bar aksi ala Lichess: ikon dengan label kecil. Tidak ada partai baru: game Ranked
					     hanya berakhir di papan, karena waktu, atau dengan menyerah. -->
					<div class="grid grid-cols-2 gap-2">
						<button type="button" onclick={flipBoard} class={barButton}>
							<ArrowUpDown class="size-5" aria-hidden="true" />
							<span>Balik papan</span>
						</button>
						<button type="button" onclick={() => resignDialog?.showModal()} class={barButton}>
							<Flag class="size-5" aria-hidden="true" />
							<span>Menyerah</span>
						</button>
					</div>
				{/if}
			{/snippet}
		</MaiaGame>
	{/key}

	<dialog
		bind:this={resignDialog}
		aria-labelledby="resign-title"
		class="m-auto w-[min(100%-2rem,20rem)] rounded-xl border border-border bg-surface-raised p-4 text-fg shadow-lg backdrop:bg-black/40"
	>
		<h2 id="resign-title" class="font-semibold">Menyerah?</h2>
		<p class="mt-1 text-sm text-fg-muted">Game ini dihitung kalah dan rating Ranked turun.</p>
		<form method="dialog" class="mt-4 grid grid-cols-2 gap-2">
			<button
				class="flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface text-sm font-medium transition-opacity active:opacity-80"
			>
				Batal
			</button>
			<button type="button" onclick={confirmResign} class={primary}>
				<Flag class="size-4" aria-hidden="true" />
				<span>Menyerah</span>
			</button>
		</form>
	</dialog>
{/if}
