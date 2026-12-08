<script lang="ts" module>
	/** Keadaan partai yang diberikan ke snippet `actions`. */
	export type GameActionsState = { gameOver: boolean; moveCount: number };
</script>

<script lang="ts">
	import { onDestroy, onMount, untrack, type Snippet } from 'svelte';
	import type { Move, Square } from 'chess.js';
	import type { Color, Key } from 'chessground/types';
	import { RotateCw } from '@lucide/svelte';
	import BoardArea from '#lib/components/BoardArea.svelte';
	import ChessBoard from '#lib/components/ChessBoard.svelte';
	import CapturedPieces from '#lib/components/CapturedPieces.svelte';
	import GameClock from '#lib/components/GameClock.svelte';
	import MaiaModelPanel from '#lib/components/MaiaModelPanel.svelte';
	import MoveStrip from '#lib/components/MoveStrip.svelte';
	import PromotionDialog from '#lib/components/PromotionDialog.svelte';
	import {
		gameStatus,
		isGameOver,
		isPromotion,
		statusText,
		toBoardPosition,
		toSquare,
		turnColor,
		type BoardPosition,
		type GameStatus,
		type PromotionPiece
	} from '#lib/chess/rules.ts';
	import { materialSummary, type MaterialSummary } from '#lib/chess/material.ts';
	import type { EngineThink, GameState } from '#lib/chess/saved-game.ts';
	import {
		flaggedColor,
		pressClock,
		remainingMs,
		stopClock,
		timeoutWinner,
		type ClockState
	} from '#lib/chess/clock.ts';
	import type { MaiaModel } from '#lib/maia/model.svelte.ts';
	import { drawRows, percent, predictionRows } from '#lib/maia/debug.ts';
	import { drawMove, eloUnderPressure, samplingFor } from '#lib/maia/play.ts';
	import { TEMPO_SAMPLES, thinkTimeMs, timePressure } from '#lib/maia/think-time.ts';
	import { crossedLowTime, endSound, moveSound, VIBRATION } from '#lib/sound.ts';
	import { feedback } from '#lib/sound.svelte.ts';

	type Props = {
		model: MaiaModel;
		/**
		 * Partai awal, baru atau dipulihkan. Hanya dibaca saat komponen dibuat; untuk berganti
		 * partai, bungkus komponen dengan `{#key}`.
		 */
		game: GameState;
		/** Dipanggil setiap partai berubah, agar pemanggil bisa menyimpannya. */
		onsave: (game: GameState) => void;
		/**
		 * Dipanggil sekali saat partai berakhir di papan atau karena waktu habis, termasuk partai yang
		 * ternyata sudah berakhir saat dipulihkan. Tidak dipanggil untuk `ended`.
		 */
		onover?: (game: GameState) => void;
		/** Partai dihentikan dari luar (mis. menyerah): jam dibekukan dan papan dikunci. */
		ended?: boolean;
		/** Nama Maia di bar pemain; bawaannya `Maia <Elo>`. */
		opponentLabel?: string;
		/** Warna di sisi bawah papan. */
		orientation: Color;
		/** Isi bar aksi di dasar layar, atau hasil partai sesudah selesai. */
		actions: Snippet<[GameActionsState]>;
	};

	let {
		model,
		game,
		onsave,
		onover,
		ended = false,
		opponentLabel,
		orientation = $bindable(),
		actions
	}: Props = $props();

	/** Selang pembaruan tampilan jam dan pemeriksaan waktu habis. */
	const CLOCK_TICK_MS = 100;

	// Partai awal hanya dibaca sekali; sesudah itu komponen ini pemilik keadaannya.
	const initial = untrack(() => game);
	const settings = initial.settings;

	// chess.js adalah sumber kebenaran aturan; state di bawah hanya cerminannya untuk UI.
	const chess = initial.chess;
	// Naik setiap kali partai dihentikan atau komponen dilepas; hasil Maia generasi lama dibuang.
	let generation = 0;
	/** Partai yang berakhir sudah dilaporkan lewat `onover`. */
	let reported = false;
	/** Lama berpikir Maia yang sudah diundi untuk gilirannya sekarang; ikut disimpan. */
	let engineThink: EngineThink | null = initial.engineThink;
	/** Lama tiap ply, sejajar dengan langkah partai; ikut disimpan. */
	let moveTimesMs: number[] = [...initial.moveTimesMs];
	/** Awal giliran yang sedang berjalan; ikut disimpan agar lama ply tetap utuh saat dipulihkan. */
	let turnStartedAt = initial.turnStartedAt;
	/** Lama berpikir pemain di beberapa langkah terakhir; hanya di memori, tidak disimpan. */
	let playerTimes: number[] = [];
	/**
	 * Awal giliran pemain yang sedang berjalan, `null` bila tidak diukur. Partai yang dipulihkan
	 * tidak diukur karena waktu selama aplikasi ditutup bukan tempo berpikir.
	 */
	let playerTurnStartedAt: number | null =
		chess.history().length === 0 && settings.playerColor === 'white' ? Date.now() : null;
	/**
	 * Event berbunyi hanya sesudah komponen terpasang: partai yang dipulihkan dalam keadaan selesai
	 * atau kehabisan waktu saat ditinggal tidak perlu disambut suara.
	 */
	let audible = false;
	/** Sisa waktu pemain di pemeriksaan jam sebelumnya, untuk mendeteksi waktu menipis. */
	let playerMsBefore: number | null = null;

	let position = $state.raw<BoardPosition>(toBoardPosition(chess));
	let status = $state.raw<GameStatus>(gameStatus(chess));
	let moveCount = $state(chess.history().length);
	/** Langkah partai dalam SAN, untuk strip langkah. */
	let moves = $state.raw<string[]>(chess.history());
	/** Bidak yang sudah dimakan dan keunggulan poin tiap pihak. */
	let material = $state.raw<MaterialSummary>(materialSummary(chess));
	/** Jam partai; `null` bila partai tanpa batas waktu. */
	let clock = $state.raw<ClockState | null>(initial.clock);
	/** Warna yang kehabisan waktu; partai selesai bila tidak `null`. */
	let flagged = $state<Color | null>(initial.flagged);
	/** Waktu tampilan jam (`Date.now()`), diperbarui berkala selama jam berjalan. */
	let now = $state(Date.now());
	let pendingPromotion = $state.raw<{ from: Square; to: Square } | null>(null);
	let thinking = $state(false);
	let engineError = $state('');

	const gameOver = $derived(isGameOver(status) || flagged !== null || ended);
	const playerTurn = $derived(position.turnColor === settings.playerColor);
	const inCheck = $derived(status.kind === 'playing' && status.check);
	/** Warna di sisi atas papan; jam pihak ini ditampilkan di atas. */
	const topColor = $derived<Color>(orientation === 'white' ? 'black' : 'white');

	const statusLine = $derived.by(() => {
		// Pemanggil yang menghentikan partai menampilkan hasilnya sendiri.
		if (ended) return '';
		if (flagged) {
			const playerFlagged = flagged === settings.playerColor;
			const winner = timeoutWinner(chess, flagged);
			if (winner === null) {
				return playerFlagged
					? 'Waktumu habis, remis: Maia tidak punya bahan untuk skakmat.'
					: 'Waktu Maia habis, remis: kamu tidak punya bahan untuk skakmat.';
			}
			return playerFlagged ? 'Waktumu habis, Maia menang.' : 'Waktu Maia habis, kamu menang!';
		}
		if (status.kind === 'checkmate') {
			return status.winner === settings.playerColor
				? 'Skakmat, kamu menang!'
				: 'Skakmat, Maia menang.';
		}
		if (gameOver) return statusText(status);
		if (!playerTurn) {
			if (model.state !== 'ready') return 'Menunggu Maia siap…';
			// Lawan online tidak memberi tahu sedang berpikir; dengan jam, cukup jamnya yang bicara.
			return settings.timeControl ? 'Giliran Maia' : 'Maia berpikir…';
		}
		return status.kind === 'playing' && status.check ? 'Skak! Giliranmu' : 'Giliranmu';
	});

	/** Keterangan singkat di baris pemain atau Maia, untuk pihak yang sedang giliran. */
	function barStatus(color: Color): string {
		if (gameOver || position.turnColor !== color) return '';
		if (color === settings.playerColor) return inCheck ? 'Skak! Giliranmu' : 'Giliranmu';
		if (model.state !== 'ready') return 'belum siap';
		// Dengan jam, cukup jamnya yang bicara (lihat statusLine).
		return settings.timeControl ? '' : 'berpikir…';
	}

	onMount(() => {
		sync();
		// Jam tetap berjalan selama halaman ditutup, jadi waktunya bisa sudah habis.
		checkFlag();
		audible = true;
	});

	// Maia melangkah begitu modelnya siap, termasuk bila model baru selesai dimuat.
	$effect(() => {
		if (model.state === 'ready') untrack(() => void requestEngineMove());
	});

	// Partai dihentikan dari luar: bekukan jam dan buang hasil Maia yang mungkin masih dihitung.
	$effect(() => {
		if (ended) untrack(halt);
	});

	// Selama jam berjalan, perbarui tampilan dan periksa waktu habis secara berkala.
	$effect(() => {
		if (clock?.running == null) return;
		const id = setInterval(checkFlag, CLOCK_TICK_MS);
		return () => clearInterval(id);
	});

	onDestroy(() => {
		generation++;
	});

	function message(e: unknown): string {
		return e instanceof Error ? e.message : String(e);
	}

	function snapshot(): GameState {
		return {
			id: initial.id,
			startedAt: initial.startedAt,
			settings,
			chess,
			clock,
			flagged,
			engineThink,
			moveTimesMs: [...moveTimesMs],
			turnStartedAt
		};
	}

	function sync() {
		position = toBoardPosition(chess);
		status = gameStatus(chess);
		moves = chess.history();
		moveCount = moves.length;
		material = materialSummary(chess);
		now = Date.now();
		// Partai selesai di papan (skakmat, remis): bekukan jam.
		if (clock && isGameOver(status)) clock = stopClock(clock, now);
		onsave(snapshot());
		if (!reported && !ended && (isGameOver(status) || flagged !== null)) {
			reported = true;
			onover?.(snapshot());
		}
	}

	function halt() {
		generation++;
		thinking = false;
		engineThink = null;
		pendingPromotion = null;
		if (clock) clock = stopClock(clock, Date.now());
		sync();
	}

	function delay(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	function recordPlayerTime(ms: number) {
		playerTimes = [...playerTimes, ms].slice(-TEMPO_SAMPLES);
	}

	function averagePlayerMs(): number | null {
		if (playerTimes.length < TEMPO_SAMPLES) return null;
		return playerTimes.reduce((sum, ms) => sum + ms, 0) / playerTimes.length;
	}

	/**
	 * Perbarui waktu tampilan dan akhiri partai bila waktu pihak yang giliran habis.
	 * Mengembalikan true bila partai berakhir karena waktu.
	 */
	function checkFlag(): boolean {
		now = Date.now();
		if (!clock || flagged) return flagged !== null;
		const color = flaggedColor(clock, now);
		if (!color) {
			watchLowTime(clock, now);
			return false;
		}
		// Buang hasil Maia yang mungkin masih dihitung.
		generation++;
		thinking = false;
		engineThink = null;
		pendingPromotion = null;
		clock = stopClock(clock, now);
		flagged = color;
		sync();
		if (audible) {
			feedback.play(endSound(timeoutWinner(chess, color), settings.playerColor));
			feedback.vibrate(VIBRATION.end);
		}
		return true;
	}

	/** Bunyikan peringatan sekali saat sisa waktu pemain turun melewati ambang waktu menipis. */
	function watchLowTime(clock: ClockState, at: number) {
		const ms = remainingMs(clock, settings.playerColor, at);
		if (audible && playerMsBefore !== null && crossedLowTime(playerMsBefore, ms)) {
			feedback.play('low-time');
			feedback.vibrate(VIBRATION.lowTime);
		}
		playerMsBefore = ms;
	}

	/** Suara dan getar sesudah satu langkah; akhir partai menggantikan suara langkahnya. */
	function announce(move: Move) {
		const after = gameStatus(chess);
		if (isGameOver(after)) {
			const winner = after.kind === 'checkmate' ? after.winner : null;
			feedback.play(endSound(winner, settings.playerColor));
			feedback.vibrate(VIBRATION.end);
			return;
		}
		feedback.play(moveSound(move));
		if (after.kind === 'playing' && after.check && after.turn === settings.playerColor) {
			feedback.vibrate(VIBRATION.check);
		}
	}

	/**
	 * Jalankan langkah di chess.js, catat lama ply-nya, lalu tekan jam pihak yang melangkah.
	 * Melempar bila ilegal.
	 */
	function applyMove(move: { from: string; to: string; promotion?: string }): Move {
		const mover = turnColor(chess);
		const played = chess.move(move);
		const movedAt = Date.now();
		moveTimesMs.push(Math.max(0, movedAt - turnStartedAt));
		turnStartedAt = movedAt;
		if (clock && settings.timeControl) {
			clock = pressClock(clock, mover, settings.timeControl, movedAt);
		}
		return played;
	}

	async function requestEngineMove() {
		const client = model.client;
		if (!client || thinking || flagged || ended) return;
		if (isGameOver(gameStatus(chess)) || turnColor(chess) === settings.playerColor) return;

		const token = ++generation;
		const { elo, timeControl } = settings;
		const fen = chess.fen();
		const ply = chess.history().length;
		// Giliran yang dipulihkan memakai lama berpikir yang sudah diundi sebelum halaman ditutup.
		const resumed = engineThink?.ply === ply ? engineThink : null;
		const startedAt = resumed?.startedAt ?? Date.now();
		const remaining = clock ? remainingMs(clock, turnColor(chess), startedAt) : null;
		const pressure = timePressure(remaining);
		const eloSelf = eloUnderPressure(elo, pressure);
		thinking = true;
		engineError = '';
		try {
			const prediction = await client.predict(fen, eloSelf, elo);
			if (token !== generation || checkFlag()) return;

			const durationMs =
				resumed?.durationMs ??
				thinkTimeMs({
					remainingMs: remaining,
					incrementMs: timeControl?.incrementMs ?? 0,
					fullmove: Math.floor(ply / 2) + 1,
					moves: prediction.moves,
					playerAvgMs: averagePlayerMs()
				});
			engineThink = { ply, startedAt, durationMs };
			onsave(snapshot());
			if (import.meta.env.DEV) {
				const think = resumed ? `${durationMs} ms (dipulihkan)` : `${durationMs} ms`;
				console.groupCollapsed(
					`[maia] ply ${ply} · Elo ${elo} (dipakai ${eloSelf}) · tekanan ${percent(pressure)} · mikir ${think}`
				);
				console.log(`inference ${Math.round(prediction.inferenceMs)} ms`);
				console.table(predictionRows(prediction.moves));
				console.groupEnd();
			}
			// Waktu hitung model sudah termasuk; jam Maia terus berjalan selama menunggu.
			await delay(Math.max(0, startedAt + durationMs - Date.now()));
			if (token !== generation || checkFlag()) return;

			const sampling = samplingFor(pressure);
			const draw = drawMove(prediction.moves, sampling);
			const uci = draw.uci;
			if (import.meta.env.DEV) {
				console.groupCollapsed(
					`[maia] undian top-p ${sampling.topP.toFixed(2)} · temp ${sampling.temperature.toFixed(2)} · dadu ${draw.roll.toFixed(3)} → ${uci} (${draw.discarded} langkah dibuang)`
				);
				console.table(drawRows(draw));
				console.groupEnd();
			}
			engineThink = null;
			const played = applyMove({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
			playerTurnStartedAt = Date.now();
			sync();
			announce(played);
		} catch (e) {
			if (token === generation) engineError = message(e);
		} finally {
			if (token === generation) thinking = false;
		}
	}

	function play(move: { from: Square; to: Square; promotion?: PromotionPiece }) {
		// Langkah yang masuk sesudah waktu habis tidak dihitung.
		if (checkFlag()) return sync();
		let played: Move | null = null;
		try {
			played = applyMove(move);
			if (playerTurnStartedAt !== null) recordPlayerTime(Date.now() - playerTurnStartedAt);
			playerTurnStartedAt = null;
		} catch {
			// Langkah ditolak chess.js; sync() di bawah mengembalikan papan ke posisi sah.
		}
		sync();
		if (played) announce(played);
		void requestEngineMove();
	}

	function handleMove(fromKey: Key, toKey: Key) {
		const from = toSquare(fromKey);
		const to = toSquare(toKey);
		if (!from || !to) return sync();
		// Pion sudah tampil di baris terakhir; langkah baru dijalankan setelah bidak dipilih.
		if (isPromotion(chess, from, to)) pendingPromotion = { from, to };
		else play({ from, to });
	}

	function promote(piece: PromotionPiece) {
		if (!pendingPromotion) return;
		const move = pendingPromotion;
		pendingPromotion = null;
		play({ ...move, promotion: piece });
	}

	function cancelPromotion() {
		pendingPromotion = null;
		sync();
	}
</script>

<!--
	Baris satu pihak: nama, keterangan giliran, bidak lawan yang sudah dimakan beserta keunggulan
	poin, dan jam bila partai memakai batas waktu.
-->
{#snippet playerBar(color: Color)}
	<GameClock
		label={color === settings.playerColor ? 'Kamu' : (opponentLabel ?? `Maia ${settings.elo}`)}
		ms={clock ? remainingMs(clock, color, now) : null}
		active={clock ? clock.running === color : !gameOver && position.turnColor === color}
		status={barStatus(color)}
		alert={inCheck && color === settings.playerColor}
	>
		{#snippet detail()}
			<CapturedPieces
				pieces={material.captured[color]}
				color={color === 'white' ? 'black' : 'white'}
				advantage={material.advantage[color]}
			/>
		{/snippet}
	</GameClock>
{/snippet}

<!--
	Layar bermain ala Lichess: strip langkah, baris lawan, papan rata atas, baris pemain, lalu bar
	aksi di dasar layar. Sisa tinggi terkumpul di antara baris pemain dan bar aksi, sehingga posisi
	papan dan kontrol tetap di semua tinggi layar. Keterangan giliran tampil di baris pemain/Maia;
	teks lengkapnya untuk pembaca layar di sini.
-->
<section class="-mt-2 flex flex-1 flex-col gap-2">
	<p aria-live="polite" class="sr-only">{statusLine}</p>

	<MoveStrip {moves} />

	<!-- reserve = dua baris pemain (2.75rem: min-h-11) beserta jaraknya ke papan (gap-2). -->
	<BoardArea reserve="6.5rem" bleed>
		{#snippet above()}
			{@render playerBar(topColor)}
		{/snippet}
		{#snippet below()}
			{@render playerBar(orientation)}
		{/snippet}
		<ChessBoard
			{position}
			{orientation}
			interactive={playerTurn && !thinking && !gameOver && !pendingPromotion}
			onmove={handleMove}
		/>

		{#if pendingPromotion}
			<PromotionDialog onselect={promote} oncancel={cancelPromotion} />
		{/if}
	</BoardArea>

	<!-- Persiapan model hanya relevan selama partai masih bisa dimainkan. -->
	{#if engineError || (!gameOver && model.state !== 'ready') || (gameOver && statusLine)}
		<div class="flex flex-col gap-3">
			{#if engineError}
				<div
					role="alert"
					class="flex flex-col gap-2 rounded-xl border border-accent bg-accent-soft p-3"
				>
					<p class="text-sm">Maia gagal melangkah: {engineError}</p>
					<button
						type="button"
						onclick={requestEngineMove}
						class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium transition-opacity active:opacity-80"
					>
						<RotateCw class="size-4" aria-hidden="true" />
						<span>Coba lagi</span>
					</button>
				</div>
			{/if}
			{#if !gameOver}
				<MaiaModelPanel {model} />
			{/if}
			{#if gameOver && statusLine}
				<p class="text-center font-semibold text-accent">{statusLine}</p>
			{/if}
		</div>
	{/if}

	<!-- Bar aksi menempel ke dasar layar: menembus padding bawah AppShell (pb 0.5rem + safe area). -->
	<div class="-mx-4 -mb-2 flex flex-col gap-3 border-t border-border px-4 py-2">
		{@render actions({ gameOver, moveCount })}
	</div>
</section>
