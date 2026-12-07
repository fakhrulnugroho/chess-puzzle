<script lang="ts">
	import {
		ChessBishop,
		ChessKing,
		ChessKnight,
		ChessPawn,
		ChessQueen,
		ChessRook,
		type LucideIcon
	} from '@lucide/svelte';
	import { bandPiece, type BandPiece } from '#lib/puzzle/band.ts';

	type Props = {
		/** Batas bawah rating band; ikonnya bidak tingkat band itu. */
		band: number;
		class?: string;
	};

	let { band, class: className = 'size-5' }: Props = $props();

	const ICONS: Record<BandPiece, LucideIcon> = {
		pawn: ChessPawn,
		knight: ChessKnight,
		bishop: ChessBishop,
		rook: ChessRook,
		queen: ChessQueen,
		king: ChessKing
	};

	const Icon = $derived(ICONS[bandPiece(band)]);
</script>

<Icon class={className} aria-hidden="true" />
