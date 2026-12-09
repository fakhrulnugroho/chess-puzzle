<script lang="ts">
	import type { Color } from 'chessground/types';
	import {
		ArrowUpDown,
		ChevronLeft,
		ChevronRight,
		ChevronsLeft,
		ChevronsRight
	} from '@lucide/svelte';
	import BoardArea from '#lib/components/BoardArea.svelte';
	import CapturedPieces from '#lib/components/CapturedPieces.svelte';
	import ChessBoard from '#lib/components/ChessBoard.svelte';
	import GameClock from '#lib/components/GameClock.svelte';
	import MoveStrip from '#lib/components/MoveStrip.svelte';
	import type { Snippet } from 'svelte';
	import type { Judgment } from '#lib/analysis/metrics.ts';
	import { clampPly, plyLabel, type Replay } from '#lib/chess/replay.ts';
	import { bestMoveShapes, judgmentShapes } from '#lib/chess/shapes.ts';

	type Props = {
		replay: Replay;
		/** Warna pemain; papan menghadap pemain dan baris "Kamu" di bawah. */
		playerColor: Color;
		/** Nama lawan, mis. "Maia Sedang" atau "Maia 1400". */
		opponentLabel: string;
		/** Baris di atas strip langkah, mis. ringkasan review. */
		review?: Snippet;
		/** Penilaian tiap langkah pemain (indeks langkah) dari analisis engine. */
		marks?: readonly (Judgment | '')[];
		/** Langkah terbaik engine (UCI) tiap posisi, sejajar dengan `replay.plies`. */
		best?: readonly string[];
	};

	let { replay, playerColor, opponentLabel, review, marks, best }: Props = $props();

	/** Posisi yang dilihat: 0 posisi awal, `last` posisi akhir. Replay dibuka dari awal. */
	let ply = $state(0);
	// Papan menghadap pemain saat dibuka; sesudahnya bisa dibalik.
	// svelte-ignore state_referenced_locally
	let orientation = $state<Color>(playerColor);

	const last = $derived(replay.sans.length);
	const shown = $derived(replay.plies[clampPly(ply, last)]);
	const label = $derived(plyLabel(ply, replay.sans[ply - 1]) ?? 'Posisi awal');
	const topColor = $derived<Color>(orientation === 'white' ? 'black' : 'white');
	/** Penilaian langkah yang baru dimainkan di posisi ini, dan langkah berikutnya bila buruk. */
	const justPlayed = $derived(ply > 0 ? marks?.[ply - 1] : undefined);
	const comingUp = $derived(ply < last ? marks?.[ply] : undefined);
	// Simbol di petak tujuan langkah yang dinilai; panah hijau menunjukkan apa yang lebih baik
	// dimainkan di posisi sebelum langkah yang dinilai buruk.
	const shapes = $derived([
		...(justPlayed ? judgmentShapes(justPlayed, shown.position.lastMove) : []),
		...(comingUp ? bestMoveShapes(best?.[ply]) : [])
	]);

	function jump(next: number) {
		ply = clampPly(next, last);
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (event.key === 'ArrowLeft') jump(ply - 1);
		else if (event.key === 'ArrowRight') jump(ply + 1);
		else if (event.key === 'Home') jump(0);
		else if (event.key === 'End') jump(last);
		else return;
		event.preventDefault();
	}

	const stepButton =
		'grid size-11 shrink-0 place-items-center rounded-xl border border-border bg-surface-raised transition hover:bg-surface active:opacity-80 disabled:opacity-40';
</script>

<svelte:window {onkeydown} />

{#snippet playerBar(color: Color)}
	<GameClock
		label={color === playerColor ? 'Kamu' : opponentLabel}
		ms={null}
		active={shown.position.turnColor === color}
		compact
	>
		{#snippet detail()}
			<CapturedPieces
				pieces={shown.material.captured[color]}
				color={color === 'white' ? 'black' : 'white'}
				advantage={shown.material.advantage[color]}
			/>
		{/snippet}
	</GameClock>
{/snippet}

<!--
	Layar putar ulang: strip langkah, baris lawan, papan yang hanya dilihat, baris pemain, lalu
	kontrol langkah di dasar layar. Tanpa engine: penanda dan panah hanya muncul bila pemanggil
	membawa hasil analisis.
-->
<section class="-mt-2 flex flex-1 flex-col gap-2">
	{#if review}{@render review()}{/if}
	<MoveStrip
		moves={replay.sans}
		current={ply - 1}
		onselect={(index: number) => jump(index + 1)}
		{marks}
	/>

	<!--
		reserve = dua baris pemain ringkas (nama 1.25rem + bidak dimakan 1.125rem) beserta jaraknya
		ke papan (gap-2).
	-->
	<BoardArea reserve="5.75rem" bleed>
		{#snippet above()}
			{@render playerBar(topColor)}
		{/snippet}
		{#snippet below()}
			{@render playerBar(orientation)}
		{/snippet}
		<ChessBoard position={shown.position} {orientation} interactive={false} {shapes} />
	</BoardArea>

	<div class="flex items-center gap-1.5">
		<button
			type="button"
			onclick={() => (orientation = orientation === 'white' ? 'black' : 'white')}
			aria-label="Balik papan"
			title="Balik papan"
			class={stepButton}
		>
			<ArrowUpDown class="size-5" aria-hidden="true" />
		</button>
		<button
			type="button"
			onclick={() => jump(0)}
			disabled={ply === 0}
			aria-label="Ke posisi awal"
			class={stepButton}
		>
			<ChevronsLeft class="size-5" aria-hidden="true" />
		</button>
		<button
			type="button"
			onclick={() => jump(ply - 1)}
			disabled={ply === 0}
			aria-label="Langkah sebelumnya"
			class={stepButton}
		>
			<ChevronLeft class="size-5" aria-hidden="true" />
		</button>
		<p class="flex min-w-0 flex-1 flex-col items-center text-center" aria-live="polite">
			<span class="max-w-full truncate text-sm font-semibold">{label}</span>
			<span class="text-xs text-fg-muted tabular-nums">
				{last === 0 ? 'Tidak ada langkah' : `${ply}/${last}`}
			</span>
		</p>
		<button
			type="button"
			onclick={() => jump(ply + 1)}
			disabled={ply === last}
			aria-label="Langkah berikutnya"
			class={stepButton}
		>
			<ChevronRight class="size-5" aria-hidden="true" />
		</button>
		<button
			type="button"
			onclick={() => jump(last)}
			disabled={ply === last}
			aria-label="Ke posisi akhir"
			class={stepButton}
		>
			<ChevronsRight class="size-5" aria-hidden="true" />
		</button>
	</div>
</section>
