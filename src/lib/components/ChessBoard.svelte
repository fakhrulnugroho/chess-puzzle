<script lang="ts">
	import 'chessground/assets/chessground.base.css';
	import 'chessground/assets/chessground.brown.css';
	import 'chessground/assets/chessground.cburnett.css';
	import { untrack } from 'svelte';
	import { Chessground } from 'chessground';
	import type { Api } from 'chessground/api';
	import type { DrawShape } from 'chessground/draw';
	import type { Color, Key } from 'chessground/types';
	import type { BoardPosition } from '#lib/chess/rules.ts';

	type Props = {
		position: BoardPosition;
		orientation?: Color;
		/** Bila false, bidak tidak bisa digerakkan (mis. partai selesai atau sedang memilih promosi). */
		interactive?: boolean;
		/** Panah dan simbol yang digambar aplikasi di atas papan, mis. penanda kesalahan. */
		shapes?: DrawShape[];
		/** Dipanggil setelah pemain menggerakkan bidak ke petak tujuan yang legal. */
		onmove?: (from: Key, to: Key) => void;
	};

	let { position, orientation = 'white', interactive = true, shapes, onmove }: Props = $props();

	let api: Api | undefined = $state.raw();

	// Chessground butuh DOM, jadi dibuat lewat attachment yang hanya berjalan di browser
	// (aman untuk prerender). Konfigurasi awal dibaca tanpa tracking agar papan tidak dibuat
	// ulang setiap props berubah; perubahan berikutnya diteruskan oleh $effect di bawah.
	function mountBoard(element: HTMLElement) {
		const board = Chessground(element, {
			coordinates: true,
			animation: { enabled: true, duration: 200 },
			premovable: { enabled: false },
			movable: {
				free: false,
				showDests: true,
				events: { after: (from, to) => onmove?.(from, to) }
			}
		});
		api = board;

		// Chessground menyimpan posisi papan (getBoundingClientRect) untuk menghitung petak yang
		// disentuh, dan hanya mengukur ulang saat ukuran papan berubah, scroll, atau resize window.
		// Papan bisa bergeser tanpa berubah ukuran (mis. panel model di bawahnya hilang), sehingga
		// klik terbaca di petak yang salah. Posisi diukur ulang setiap interaksi dimulai; listener
		// capture di wrap berjalan sebelum handler chessground di cg-board.
		const refreshBounds = () => board.state.dom.bounds.clear();
		element.addEventListener('mousedown', refreshBounds, { capture: true });
		element.addEventListener('touchstart', refreshBounds, { capture: true, passive: true });

		return () => {
			element.removeEventListener('mousedown', refreshBounds, { capture: true });
			element.removeEventListener('touchstart', refreshBounds, { capture: true });
			board.destroy();
			api = undefined;
		};
	}

	// Posisi baru: fen, giliran, sorotan, dan langkah legal diperbarui sekaligus.
	$effect(() => {
		if (!api) return;
		const { fen, turnColor, check, lastMove, dests } = position;
		const movableColor = untrack(() => interactive) ? turnColor : undefined;
		api.set({ fen, turnColor, check, lastMove, movable: { color: movableColor, dests } });
	});

	// Kunci/buka papan tanpa menyentuh posisi. Penting saat memilih promosi: pion sudah
	// berada di baris terakhir dan tidak boleh melompat balik sebelum pilihan dibuat.
	$effect(() => {
		if (!api) return;
		const movableColor = interactive ? untrack(() => position.turnColor) : undefined;
		api.set({ movable: { color: movableColor } });
	});

	$effect(() => {
		api?.set({ orientation });
	});

	// Berjalan sesudah effect posisi, jadi gambar ikut posisi yang baru tampil.
	$effect(() => {
		api?.setAutoShapes(shapes ?? []);
	});
</script>

<div {@attach mountBoard} class="board size-full"></div>

<style>
	/*
	 * Offset koordinat bawaan chessground disetel untuk papan Lichess dan meleset di papan kecil.
	 * Angka rank ditaruh di pojok kiri atas kotak, huruf file di pojok kanan bawah. Ukurannya kecil
	 * agar tidak bersaing dengan bidak di papan selebar ponsel.
	 */
	.board :global(coords) {
		font-size: 10px;
		font-weight: 600;
		opacity: 1;
	}
	/*
	 * Warna selang-seling bawaan tema brown mengira angka rank ada di tepi kanan. Di tepi kiri
	 * warna petaknya kebalikannya, jadi warnanya ditukar: terang di petak gelap, gelap di petak terang.
	 */
	.board:global(.orientation-white) :global(coords.ranks coord:nth-child(odd)),
	.board:global(.orientation-black) :global(coords.ranks coord:nth-child(even)) {
		color: rgb(255 255 255 / 0.9);
	}
	.board:global(.orientation-white) :global(coords.ranks coord:nth-child(even)),
	.board:global(.orientation-black) :global(coords.ranks coord:nth-child(odd)) {
		color: rgb(72 72 72 / 0.9);
	}
	.board :global(coords.ranks) {
		top: 0;
		left: 0;
	}
	.board :global(coords.ranks coord) {
		transform: none;
		padding: 2px 0 0 3px;
	}
	.board :global(coords.files) {
		bottom: 0;
		left: 0;
		height: auto;
	}
	.board :global(coords.files coord) {
		text-align: right;
		padding: 0 3px 1px 0;
	}
</style>
