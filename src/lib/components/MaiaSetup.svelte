<script lang="ts">
	import type { Color } from 'chessground/types';
	import { Play } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { DIFFICULTIES, nearestDifficulty, type Difficulty } from '#lib/maia/play.ts';
	import { TIME_CONTROLS, timeControlLabel, type TimeControl } from '#lib/chess/clock.ts';
	import type { GameSettings } from '#lib/chess/saved-game.ts';

	type Props = {
		/** Elo partai sebelumnya; kesulitan terdekatnya terpilih saat panel dibuka. */
		initialElo: number;
		/** Time control yang terpilih saat panel dibuka; `null` berarti tanpa batas waktu. */
		initialTimeControl: TimeControl | null;
		/** Dipanggil dengan warna final (pilihan acak sudah diundi). */
		onstart: (settings: GameSettings) => void;
	};

	let { initialElo, initialTimeControl, onstart }: Props = $props();

	type ColorChoice = Color | 'random';

	const COLOR_OPTIONS: { value: ColorChoice; label: string }[] = [
		{ value: 'white', label: 'Putih' },
		{ value: 'black', label: 'Hitam' },
		{ value: 'random', label: 'Acak' }
	];

	let colorChoice = $state<ColorChoice>('white');
	// Hanya nilai awal; sesudah itu pilihan user yang berlaku.
	// svelte-ignore state_referenced_locally
	let difficulty = $state<Difficulty>(nearestDifficulty(initialElo).id);
	// svelte-ignore state_referenced_locally
	let timeControl = $state.raw<TimeControl | null>(initialTimeControl);

	const TIME_OPTIONS: (TimeControl | null)[] = [null, ...TIME_CONTROLS];

	/** Label tombol; "Tanpa waktu" dipendekkan agar muat satu baris di grid empat kolom. */
	function timeOptionLabel(option: TimeControl | null): string {
		return option ? timeControlLabel(option) : 'Bebas';
	}

	function start() {
		const playerColor =
			colorChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : colorChoice;
		const elo = DIFFICULTIES.find((option) => option.id === difficulty)!.elo;
		onstart({ playerColor, elo, timeControl });
	}
</script>

<!-- Tanpa card agar seluruh pilihan dan tombol Mulai muat di layar 360×640 tanpa scroll. -->
<div class="flex flex-col gap-5">
	<fieldset class="flex flex-col gap-2">
		<legend class="mb-2 text-sm text-fg-muted">Kamu bermain sebagai</legend>
		<div class="grid grid-cols-3 gap-2">
			{#each COLOR_OPTIONS as option (option.value)}
				<button
					type="button"
					onclick={() => (colorChoice = option.value)}
					aria-pressed={colorChoice === option.value}
					class="min-h-11 rounded-xl border text-sm transition-opacity active:opacity-80 {colorChoice ===
					option.value
						? 'border-accent bg-accent-soft font-semibold'
						: 'border-border bg-surface-raised'}"
				>
					{option.label}
				</button>
			{/each}
		</div>
	</fieldset>

	<fieldset class="flex flex-col gap-2">
		<legend class="mb-2 text-sm text-fg-muted">Waktu (menit + detik/langkah)</legend>
		<div class="grid grid-cols-4 gap-2">
			{#each TIME_OPTIONS as option (timeControlLabel(option))}
				<button
					type="button"
					onclick={() => (timeControl = option)}
					aria-pressed={timeControl === option}
					aria-label={option ? undefined : timeControlLabel(option)}
					class="min-h-11 rounded-xl border px-1 text-sm leading-tight transition-opacity active:opacity-80 {timeControl ===
					option
						? 'border-accent bg-accent-soft font-semibold'
						: 'border-border bg-surface-raised'}"
				>
					{timeOptionLabel(option)}
				</button>
			{/each}
		</div>
	</fieldset>

	<fieldset class="flex flex-col gap-2">
		<legend class="mb-2 text-sm text-fg-muted">Kesulitan</legend>
		<div class="grid grid-cols-3 gap-2">
			{#each DIFFICULTIES as option (option.id)}
				<button
					type="button"
					onclick={() => (difficulty = option.id)}
					aria-pressed={difficulty === option.id}
					class="min-h-11 rounded-xl border text-sm transition-opacity active:opacity-80 {difficulty ===
					option.id
						? 'border-accent bg-accent-soft font-semibold'
						: 'border-border bg-surface-raised'}"
				>
					{option.label}
				</button>
			{/each}
		</div>
		<p class="text-sm text-fg-muted">
			Mau lawan Elo tertentu?
			<a
				href={resolve('/main/ranked')}
				class="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline"
			>
				Main Ranked
			</a>
		</p>
	</fieldset>

	<button
		type="button"
		onclick={start}
		class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
	>
		<Play class="size-4" aria-hidden="true" />
		<span>Mulai</span>
	</button>
</div>
