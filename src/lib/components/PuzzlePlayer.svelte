<script module lang="ts">
	/** Status yang diteruskan ke snippet `next`. */
	export type PlayerStatus = {
		/** Puzzle terpecahkan. */
		solved: boolean;
		/** Puzzle tidak bisa dimainkan karena datanya rusak. */
		invalid: boolean;
		/**
		 * Catat puzzle sebagai dilewati sebelum pindah puzzle. Tidak berbuat apa-apa bila hasilnya
		 * sudah dilaporkan (mis. sudah terpecahkan).
		 */
		skip: () => void;
	};
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Square } from 'chess.js';
	import type { Key } from 'chessground/types';
	import { LoaderCircle, RotateCcw } from '@lucide/svelte';
	import type { Puzzle } from '#lib/api/puzzle.ts';
	import { PuzzleSession, type PuzzleMove } from '#lib/chess/puzzle.ts';
	import { PuzzleAttempt, skippedResult, type PuzzleResult } from '#lib/chess/puzzle-attempt.ts';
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

	// Judul dan tombol kembali milik halaman (TopBar); komponen ini mengisi sisa tinggi layar
	// dengan status, papan, dan kontrol, jadi induknya harus flex kolom.
	type Props = {
		/** Puzzle yang dimainkan; null selama halaman memuat atau gagal memuat. */
		puzzle: Puzzle | null;
		loading: boolean;
		/** Pesan gagal memuat dari halaman. Bila ada, tombol diganti snippet `errorAction`. */
		error?: string | null;
		/** Tombol pengganti saat `error` ada; dirender selebar dua kolom. */
		errorAction?: Snippet;
		/** Tombol di samping "Ulangi", mis. "Berikutnya" atau "Lewati". */
		next: Snippet<[PlayerStatus]>;
		/**
		 * Dipanggil sekali per puzzle: saat terpecahkan, atau saat `skip()` dari snippet `next`.
		 * Memecahkan ulang sesudah "Ulangi" tidak mengubah hasil yang sudah dilaporkan.
		 */
		onresult?: (result: PuzzleResult) => void;
	};

	let { puzzle, loading, error = null, errorAction, next, onresult }: Props = $props();

	/** Jeda sebelum lawan membalas, agar animasi langkah user selesai lebih dulu. */
	const REPLY_DELAY_MS = 400;
	const INVALID_PUZZLE = 'Puzzle ini tidak bisa dimainkan. Lanjut ke puzzle berikutnya.';

	type Feedback = 'idle' | 'correct' | 'wrong';

	let session = $state.raw<PuzzleSession | null>(null);
	let position = $state.raw<BoardPosition | null>(null);
	let invalid = $state(false);
	let feedback = $state<Feedback>('idle');
	let replying = $state(false);
	let pendingPromotion = $state.raw<{ from: Square; to: Square } | null>(null);

	let replyTimer: ReturnType<typeof setTimeout> | undefined;
	/** Pencatat puzzle yang sedang dimainkan; bukan $state karena tidak tampil di UI. */
	let attempt: PuzzleAttempt | null = null;
	/** Hasil puzzle ini sudah dikirim lewat `onresult`. */
	let reported = false;

	const solved = $derived(position !== null && session?.state === 'solved');
	const progress = $derived(position && session ? session.progress : null);
	const sideLabel = $derived(session?.playerColor === 'black' ? 'hitam' : 'putih');

	const statusText = $derived.by(() => {
		if (error) return error;
		if (invalid) return INVALID_PUZZLE;
		if (loading || !position) return 'Memuat puzzle…';
		if (solved) return 'Selesai! Puzzle terpecahkan.';
		if (replying) return 'Lawan membalas…';
		if (feedback === 'wrong') return 'Belum tepat, coba lagi.';
		if (feedback === 'correct') return 'Bagus! Lanjutkan.';
		return `Giliran kamu, main sebagai ${sideLabel}.`;
	});

	// Setiap puzzle baru memulai permainan dari awal.
	$effect(() => {
		const current = puzzle;
		clearReply();
		pendingPromotion = null;
		feedback = 'idle';
		invalid = false;
		session = null;
		position = null;
		attempt = null;
		reported = false;
		if (current) {
			try {
				// Pakai variabel lokal, bukan sync(): membaca `session` di sini menjadikannya
				// dependency effect ini, lalu effect memicu dirinya sendiri tanpa henti.
				const fresh = new PuzzleSession(current);
				session = fresh;
				position = toBoardPosition(fresh.chess);
				attempt = new PuzzleAttempt(performance.now(), document.hidden);
			} catch {
				invalid = true;
			}
		}
		return clearReply;
	});

	// Timer puzzle berhenti sementara selama tab tersembunyi.
	$effect(() => {
		function handleVisibility() {
			const now = performance.now();
			if (document.hidden) attempt?.pause(now);
			else attempt?.resume(now);
		}
		document.addEventListener('visibilitychange', handleVisibility);
		return () => document.removeEventListener('visibilitychange', handleVisibility);
	});

	function sync() {
		if (session) position = toBoardPosition(session.chess);
	}

	function clearReply() {
		clearTimeout(replyTimer);
		replyTimer = undefined;
		replying = false;
	}

	function markInvalid() {
		invalid = true;
		session = null;
		position = null;
	}

	function report(result: PuzzleResult) {
		if (reported) return;
		reported = true;
		onresult?.(result);
	}

	function checkSolved() {
		if (session?.state === 'solved' && attempt) report(attempt.finish('solved', performance.now()));
	}

	/** Suara dan getar sesudah langkah pemain atau balasan lawan. */
	function announce(current: PuzzleSession, wrong: boolean) {
		if (wrong) {
			// Bidak kembali ke petak asal, jadi tidak ada suara langkah.
			sound.play('error');
			sound.vibrate(VIBRATION.error);
		} else if (current.state === 'solved') {
			sound.play('solved');
			sound.vibrate(VIBRATION.solved);
		} else {
			const move = lastPlayedMove(current.chess);
			if (move) sound.play(moveSound(move));
		}
	}

	function skip() {
		if (reported) return;
		report(skippedResult(attempt, performance.now()));
	}

	function play(move: PuzzleMove) {
		if (!session) return;
		feedback = session.play(move);
		if (feedback === 'wrong') attempt?.recordWrong();
		sync();
		announce(session, feedback === 'wrong');
		checkSolved();
		if (session.state !== 'opponent') return;

		const current = session;
		replying = true;
		replyTimer = setTimeout(() => {
			replyTimer = undefined;
			replying = false;
			try {
				current.playReply();
				sync();
				announce(current, false);
				checkSolved();
			} catch {
				markInvalid();
			}
		}, REPLY_DELAY_MS);
	}

	function handleMove(fromKey: Key, toKey: Key) {
		const from = toSquare(fromKey);
		const to = toSquare(toKey);
		if (!session || !from || !to) return sync();
		// Pion sudah tampil di baris terakhir; langkah baru dinilai setelah bidak dipilih.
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

	function retry() {
		if (!session) return;
		clearReply();
		pendingPromotion = null;
		session.reset();
		attempt?.recordRetry();
		feedback = 'idle';
		sync();
	}
</script>

<section class="flex flex-1 flex-col gap-4">
	<p
		aria-live="polite"
		class="{solved || feedback === 'wrong' ? 'font-semibold' : ''} {solved && !error
			? 'text-accent'
			: 'text-fg-muted'}"
	>
		{statusText}
	</p>

	<!-- Papan selebar layar seperti layar bermain lain; sisa tinggi jatuh di atas blok kontrol. -->
	<BoardArea bleed>
		{#if session && position && !error}
			<ChessBoard
				{position}
				orientation={session.playerColor}
				interactive={!solved && !replying && !pendingPromotion}
				onmove={handleMove}
			/>
			{#if pendingPromotion}
				<PromotionDialog onselect={promote} oncancel={cancelPromotion} />
			{/if}
		{:else}
			<div
				class="board grid size-full place-items-center overflow-hidden rounded-sm opacity-60"
				aria-hidden="true"
			>
				{#if loading}
					<LoaderCircle class="size-8 animate-spin text-fg" />
				{/if}
			</div>
		{/if}
	</BoardArea>

	<div class="flex flex-col gap-3">
		{#if progress && !error}
			<p class="flex justify-between text-sm text-fg-muted">
				<span>Langkah {Math.min(progress.done + 1, progress.total)} dari {progress.total}</span>
				{#if session?.puzzle.difficulty}
					<span>Kesulitan {session.puzzle.difficulty}/5</span>
				{/if}
			</p>
		{/if}

		<div class="grid grid-cols-2 gap-2">
			{#if error && errorAction}
				<div class="col-span-2 grid">{@render errorAction()}</div>
			{:else}
				<button
					type="button"
					onclick={retry}
					disabled={!session || loading}
					class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised text-sm font-medium transition-opacity active:opacity-80 disabled:opacity-40"
				>
					<RotateCcw class="size-4" aria-hidden="true" />
					<span>Ulangi</span>
				</button>
				{@render next({ solved, invalid, skip })}
			{/if}
		</div>
	</div>
</section>

<style>
	/* Placeholder papan saat memuat: 8×8 kotak. */
	.board {
		background: repeating-conic-gradient(var(--board-dark) 0 25%, var(--board-light) 0 50%) 0 0 /
			25% 25%;
	}
</style>
