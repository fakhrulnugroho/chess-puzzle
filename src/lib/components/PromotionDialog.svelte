<script lang="ts">
	import { ChessBishop, ChessKnight, ChessQueen, ChessRook, type LucideIcon } from '@lucide/svelte';
	import { PROMOTION_PIECES, type PromotionPiece } from '#lib/chess/rules.ts';

	type Props = {
		onselect: (piece: PromotionPiece) => void;
		/** Dipanggil lewat tombol Batal atau tombol Escape. */
		oncancel: () => void;
	};

	let { onselect, oncancel }: Props = $props();

	const PROMOTION_LABEL: Record<PromotionPiece, { label: string; icon: LucideIcon }> = {
		q: { label: 'Menteri', icon: ChessQueen },
		r: { label: 'Benteng', icon: ChessRook },
		b: { label: 'Gajah', icon: ChessBishop },
		n: { label: 'Kuda', icon: ChessKnight }
	};

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') oncancel();
	}

	function focusOnMount(element: HTMLElement) {
		element.focus();
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Menutupi papan; induknya harus `relative`. -->
<div
	role="dialog"
	aria-modal="true"
	aria-labelledby="promotion-title"
	class="absolute inset-0 z-20 grid place-items-center bg-surface/70 backdrop-blur-sm"
>
	<div class="rounded-xl border border-border bg-surface-raised p-4 shadow-lg">
		<h2 id="promotion-title" class="text-center font-semibold">Promosi ke</h2>
		<div class="mt-3 grid grid-cols-4 gap-2">
			{#each PROMOTION_PIECES as piece, index (piece)}
				{@const { label, icon: Icon } = PROMOTION_LABEL[piece]}
				<button
					type="button"
					{@attach index === 0 ? focusOnMount : undefined}
					onclick={() => onselect(piece)}
					class="flex size-16 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors hover:bg-accent-soft hover:text-accent active:bg-accent-soft"
				>
					<Icon class="size-7" aria-hidden="true" />
					<span>{label}</span>
				</button>
			{/each}
		</div>
		<button
			type="button"
			onclick={oncancel}
			class="mt-3 flex min-h-11 w-full items-center justify-center rounded-lg text-sm font-medium text-fg-muted transition-colors hover:bg-surface hover:text-fg"
		>
			Batal
		</button>
	</div>
</div>
