<script lang="ts">
	import type { Color } from 'chessground/types';
	import { Play } from '@lucide/svelte';
	import { MAIA_LEVELS } from '#lib/maia/play.ts';
	import { bandTier } from '#lib/puzzle/band.ts';
	import LevelIcon from '#lib/components/LevelIcon.svelte';
	import { TIME_CONTROLS, timeControlLabel, type TimeControl } from '#lib/chess/clock.ts';
	import type { GameSettings } from '#lib/chess/saved-game.ts';

	type Props = {
		/** Level yang terpilih saat panel dibuka, mis. level partai sebelumnya. */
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
	let elo = $state(initialElo);
	// svelte-ignore state_referenced_locally
	let timeControl = $state.raw<TimeControl | null>(initialTimeControl);

	const TIME_OPTIONS: (TimeControl | null)[] = [null, ...TIME_CONTROLS];

	/** Label tombol; "Tanpa waktu" dipendekkan agar muat satu baris di grid empat kolom. */
	function timeOptionLabel(option: TimeControl | null): string {
		return option ? timeControlLabel(option) : 'Bebas';
	}

	const MIN_ELO = MAIA_LEVELS[0];
	const MAX_ELO = MAIA_LEVELS[MAIA_LEVELS.length - 1];
	const ELO_STEP = MAIA_LEVELS[1] - MAIA_LEVELS[0];

	/** Posisi Elo di lintasan slider, 0 sampai 1. */
	function eloRatio(value: number): number {
		return (value - MIN_ELO) / (MAX_ELO - MIN_ELO);
	}

	/** Level pertama tiap kelompok bidak (Pion, Kuda, …), untuk penanda di bawah slider. */
	const GROUP_STARTS = MAIA_LEVELS.filter(
		(level, i) => i === 0 || bandTier(level) !== bandTier(MAIA_LEVELS[i - 1])
	);

	const tier = $derived(bandTier(elo));

	function start() {
		const playerColor =
			colorChoice === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : colorChoice;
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

	<div class="elo-field flex flex-col gap-1">
		<div class="flex items-baseline justify-between gap-2">
			<label for="maia-elo" class="text-sm text-fg-muted">Level Maia (Elo)</label>
			<p class="flex items-center gap-1.5" aria-hidden="true">
				<LevelIcon band={elo} class="size-4 self-center text-accent" />
				<span class="text-sm text-fg-muted">{tier}</span>
				<span class="text-lg font-semibold tabular-nums">{elo}</span>
			</p>
		</div>
		<input
			id="maia-elo"
			type="range"
			min={MIN_ELO}
			max={MAX_ELO}
			step={ELO_STEP}
			bind:value={elo}
			aria-valuetext="{tier}, {elo} Elo"
			class="elo-slider"
			style:--fill={eloRatio(elo)}
		/>
		<!-- Penanda kelompok bidak, sejajar dengan titik tengah tombol geser di level awal kelompok. -->
		<div class="relative h-4" aria-hidden="true">
			{#each GROUP_STARTS as level (level)}
				<span
					class="absolute top-0 -translate-x-1/2 transition-colors {tier === bandTier(level)
						? 'text-accent'
						: 'text-fg-muted'}"
					style:left="calc(var(--thumb) / 2 + (100% - var(--thumb)) * {eloRatio(level)})"
				>
					<LevelIcon band={level} class="size-4" />
				</span>
			{/each}
		</div>
	</div>

	<button
		type="button"
		onclick={start}
		class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-accent-fg transition-opacity active:opacity-80"
	>
		<Play class="size-4" aria-hidden="true" />
		<span>Mulai</span>
	</button>
</div>

<style>
	/* Ukuran tombol geser; dipakai juga untuk menyejajarkan penanda kelompok dan isian lintasan. */
	.elo-field {
		--thumb: 28px;
	}

	.elo-slider {
		--track: 6px;
		appearance: none;
		width: 100%;
		min-height: 2.75rem;
		background: transparent;
		cursor: pointer;
	}

	.elo-slider:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		border-radius: 0.75rem;
	}

	.elo-slider::-webkit-slider-runnable-track {
		height: var(--track);
		border-radius: 9999px;
		background: linear-gradient(
			to right,
			var(--accent) calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--fill)),
			var(--border) 0
		);
	}

	.elo-slider::-webkit-slider-thumb {
		appearance: none;
		width: var(--thumb);
		height: var(--thumb);
		margin-top: calc((var(--track) - var(--thumb)) / 2);
		border: 3px solid var(--accent);
		border-radius: 9999px;
		background: var(--surface-raised);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
	}

	.elo-slider::-moz-range-track {
		height: var(--track);
		border-radius: 9999px;
		background: var(--border);
	}

	.elo-slider::-moz-range-progress {
		height: var(--track);
		border-radius: 9999px;
		background: var(--accent);
	}

	.elo-slider::-moz-range-thumb {
		box-sizing: border-box;
		width: var(--thumb);
		height: var(--thumb);
		border: 3px solid var(--accent);
		border-radius: 9999px;
		background: var(--surface-raised);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
	}
</style>
