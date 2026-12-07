<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Square } from 'chess.js';
	import type { DrawShape } from 'chessground/draw';
	import type { Key } from 'chessground/types';
	import type { RushPuzzle } from '#lib/api/puzzle-rush.ts';
	import { bestMoveShapes } from '#lib/chess/shapes.ts';
	import { PuzzleSession, type PuzzleMove } from '#lib/chess/puzzle.ts';
	import {
		isPromotion,
		lastPlayedMove,
		toBoardPosition,
		toSquare,
		type BoardPosition
	} from '#lib/chess/rules.ts';
	import { moveSound, VIBRATION } from '#lib/sound.ts';
	import { feedback as sound } from '#lib/sound.svelte.ts';
	import BoardArea from '#lib/components/BoardArea.svelte';
	import ChessBoard from '#lib/components/ChessBoard.svelte';
	import PromotionDialog from '#lib/components/PromotionDialog.svelte';

	// Papan satu puzzle Puzzle Rush. Berbeda dari PuzzlePlayer: satu langkah salah langsung
	// menggagalkan puzzle, tanpa "Ulangi". Hasil dilaporkan seketika agar run bisa langsung
	// disimpan; pindah ke puzzle berikutnya diatur halaman. Induknya harus flex kolom.
	type Props = {
		puzzle: RushPuzzle;
		/** `false` membekukan papan, mis. saat run berakhir. */
		active: boolean;
		/** Baris di atas papan, mis. skor, strike, dan jam. */
		above?: Snippet;
		/** Tinggi `above` beserta jaraknya ke papan, sebagai panjang CSS. */
		reserve?: string;
		/** Dipanggil sekali per puzzle: saat terpecahkan atau saat langkah pertama yang salah. */
		onresult: (solved: boolean, durationMs: number) => void;
		/** Data puzzle rusak sehingga tidak bisa dimainkan. */
		oninvalid: () => void;
	};

	let { puzzle, active, above, reserve = '0px', onresult, oninvalid }: Props = $props();

	/** Jeda sebelum lawan membalas, agar animasi langkah user selesai lebih dulu. */
	const REPLY_DELAY_MS = 300;

	type Outcome = 'playing' | 'solved' | 'failed';

	let session = $state.raw<PuzzleSession | null>(null);
	let position = $state.raw<BoardPosition | null>(null);
	let outcome = $state<Outcome>('playing');
	let replying = $state(false);
	let pendingPromotion = $state.raw<{ from: Square; to: Square } | null>(null);
	/** Langkah benar yang ditunjukkan sesudah puzzle gagal. */
	let shapes = $state.raw<DrawShape[]>([]);

	let replyTimer: ReturnType<typeof setTimeout> | undefined;
	/** Awal puzzle ini (`performance.now()`); bukan $state karena tidak tampil di UI. */
	let startedAt = 0;

	const sideLabel = $derived(session?.playerColor === 'black' ? 'hitam' : 'putih');
	const statusText = $derived.by(() => {
		if (outcome === 'solved') return 'Benar!';
		if (outcome === 'failed') return 'Salah. Langkah yang benar ditandai panah.';
		if (replying) return 'Lawan membalas…';
		return `Giliran kamu, main sebagai ${sideLabel}.`;
	});

	// Setiap puzzle baru dimainkan dari awal.
	$effect(() => {
		const current = puzzle;
		clearReply();
		pendingPromotion = null;
		outcome = 'playing';
		shapes = [];
		try {
			// Variabel lokal, bukan membaca `session`, agar effect tidak memicu dirinya sendiri.
			const fresh = new PuzzleSession(current);
			session = fresh;
			position = toBoardPosition(fresh.chess);
			startedAt = performance.now();
		} catch {
			session = null;
			position = null;
			oninvalid();
		}
		return clearReply;
	});

	function clearReply() {
		clearTimeout(replyTimer);
		replyTimer = undefined;
		replying = false;
	}

	function sync() {
		if (session) position = toBoardPosition(session.chess);
	}

	function finish(solved: boolean) {
		outcome = solved ? 'solved' : 'failed';
		onresult(solved, performance.now() - startedAt);
	}

	function afterMove(current: PuzzleSession) {
		if (current.state === 'solved') {
			sound.play('solved');
			sound.vibrate(VIBRATION.solved);
			finish(true);
			return;
		}
		const move = lastPlayedMove(current.chess);
		if (move) sound.play(moveSound(move));
	}

	function play(move: PuzzleMove) {
		if (!session || outcome !== 'playing') return;
		const current = session;
		// Pada puzzle rush tanpa alternatif, langkah pemain berikutnya ada di indeks 2 × langkah benar.
		const expected = current.puzzle.moves[current.progress.done * 2];
		if (current.play(move) === 'wrong') {
			sync();
			sound.play('error');
			sound.vibrate(VIBRATION.error);
			shapes = bestMoveShapes(expected);
			finish(false);
			return;
		}
		sync();
		afterMove(current);
		if (current.state !== 'opponent') return;

		replying = true;
		replyTimer = setTimeout(() => {
			replyTimer = undefined;
			replying = false;
			try {
				current.playReply();
			} catch {
				session = null;
				position = null;
				oninvalid();
				return;
			}
			sync();
			afterMove(current);
		}, REPLY_DELAY_MS);
	}

	function handleMove(fromKey: Key, toKey: Key) {
		const from = toSquare(fromKey);
		const to = toSquare(toKey);
		if (!session || !from || !to) return sync();
		if (isPromotion(session.chess, from, to)) pendingPromotion = { from, to };
		else play({ from, to });
	}

	function promote(piece: PuzzleMove['promotion']) {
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

<div class="flex flex-1 flex-col gap-3">
	<BoardArea bleed {above} {reserve}>
		{#if session && position}
			<ChessBoard
				{position}
				{shapes}
				orientation={session.playerColor}
				interactive={active && outcome === 'playing' && !replying && !pendingPromotion}
				onmove={handleMove}
			/>
			{#if pendingPromotion}
				<PromotionDialog onselect={promote} oncancel={cancelPromotion} />
			{/if}
		{:else}
			<div class="board size-full rounded-sm opacity-60" aria-hidden="true"></div>
		{/if}
	</BoardArea>

	<p
		aria-live="polite"
		class={[
			'flex min-h-6 items-center justify-between gap-3 text-sm',
			outcome === 'playing' ? 'text-fg-muted' : 'font-semibold',
			outcome === 'solved' && 'text-accent',
			outcome === 'failed' && 'text-judgment-blunder'
		]}
	>
		<span>{statusText}</span>
		<span class="shrink-0 font-normal text-fg-muted tabular-nums">Rating {puzzle.rating}</span>
	</p>
</div>

<style>
	/* Placeholder papan: 8×8 kotak. */
	.board {
		background: repeating-conic-gradient(var(--board-dark) 0 25%, var(--board-light) 0 50%) 0 0 /
			25% 25%;
	}
</style>
