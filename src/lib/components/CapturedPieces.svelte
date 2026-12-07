<script lang="ts">
	// Ikon bidak diambil dari set yang sama dengan papan (selector `.cg-wrap piece.<jenis>.<warna>`).
	import 'chessground/assets/chessground.base.css';
	import 'chessground/assets/chessground.cburnett.css';
	import type { PieceSymbol } from 'chess.js';
	import type { Color } from 'chessground/types';

	type Props = {
		/** Bidak yang dimakan, sudah urut dari pion ke menteri. */
		pieces: PieceSymbol[];
		/** Warna bidak yang dimakan, yaitu warna lawan. */
		color: Color;
		/** Keunggulan material dalam poin; 0 bila tidak unggul. */
		advantage: number;
	};

	let { pieces, color, advantage }: Props = $props();

	const ROLE: Record<PieceSymbol, string> = {
		p: 'pawn',
		n: 'knight',
		b: 'bishop',
		r: 'rook',
		q: 'queen',
		k: 'king'
	};

	const NAME: Record<PieceSymbol, string> = {
		p: 'pion',
		n: 'kuda',
		b: 'gajah',
		r: 'benteng',
		q: 'menteri',
		k: 'raja'
	};

	/** Bidak sejenis dikelompokkan agar bisa ditumpuk rapat. */
	const groups = $derived.by(() => {
		const result: { type: PieceSymbol; count: number }[] = [];
		for (const type of pieces) {
			const last = result.at(-1);
			if (last?.type === type) last.count++;
			else result.push({ type, count: 1 });
		}
		return result;
	});

	const label = $derived.by(() => {
		const parts = groups.map((g) => `${g.count} ${NAME[g.type]}`);
		const eaten = parts.length ? `Memakan ${parts.join(', ')}` : 'Belum memakan bidak';
		return advantage > 0 ? `${eaten}, unggul ${advantage} poin` : eaten;
	});
</script>

<!-- Tinggi tetap agar baris pemain tidak berubah tinggi saat bidak pertama dimakan. -->
<div role="img" aria-label={label} class="flex h-4.5 items-center gap-1.5 text-xs">
	{#each groups as group (group.type)}
		<span class="cg-wrap captured">
			{#each { length: group.count }, i (i)}
				<piece class="{ROLE[group.type]} {color}"></piece>
			{/each}
		</span>
	{/each}
	{#if advantage > 0}
		<span class="font-semibold tabular-nums opacity-80">+{advantage}</span>
	{/if}
</div>

<style>
	/*
		Flex ditulis di sini, bukan lewat utility `flex`: `.cg-wrap { display: block }` dari CSS
		chessground berada di luar cascade layer sehingga selalu mengalahkan utility Tailwind.
	*/
	.captured {
		display: flex;
	}

	/* Ikon bidak papan dipakai sebagai gambar biasa, bukan bidak berposisi absolut di papan. */
	.captured :global(piece) {
		position: static;
		display: block;
		width: 1.125rem;
		height: 1.125rem;
		background-size: cover;
		will-change: auto;
	}

	/* Bidak sejenis ditumpuk sebagian. */
	.captured :global(piece + piece) {
		margin-left: -0.5rem;
	}

	/* Mode gelap: bidak hitam diberi garis tepi terang tipis agar tidak tenggelam di permukaan gelap. */
	@media (prefers-color-scheme: dark) {
		.captured :global(piece.black) {
			filter: drop-shadow(0 0 1px rgb(255 255 255 / 0.5));
		}
	}
</style>
