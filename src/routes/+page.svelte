<script lang="ts">
	import { resolve } from '$app/paths';
	import { ChevronRight, Puzzle, Zap } from '@lucide/svelte';
	import ActiveRunCard from '#lib/components/ActiveRunCard.svelte';
	import InstallCard from '#lib/components/InstallCard.svelte';

	/** Ada latihan berjalan: kartu Lanjutkan jadi aksi utama, tautan puzzle turun jadi sekunder. */
	let hasActiveRun = $state(false);

	const secondary = 'border border-border bg-surface-raised';
</script>

<svelte:head>
	<title>Beranda · Chess Puzzle</title>
</svelte:head>

<section class="flex flex-col gap-6">
	<div>
		<h1 class="text-2xl font-bold tracking-tight">Puzzle hari ini</h1>
		<p class="mt-1 text-fg-muted">Asah taktik dengan beberapa puzzle singkat.</p>
	</div>

	<InstallCard />

	<ActiveRunCard onresolve={(run) => (hasActiveRun = run !== null)} />

	<ul class="flex flex-col gap-2">
		<li>
			<a
				href={resolve('/puzzle')}
				class="flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 transition-opacity active:opacity-80 {hasActiveRun
					? secondary
					: 'bg-accent text-accent-fg'}"
			>
				<Puzzle class="size-5 shrink-0" aria-hidden="true" />
				<span class="min-w-0 flex-1">
					<span class="block font-semibold">
						{hasActiveRun ? 'Pilih sesi lain' : 'Mulai latihan'}
					</span>
					<span class="block text-sm opacity-80">Sesi puzzle bernomor, dimainkan berurutan.</span>
				</span>
				<ChevronRight class="size-5 shrink-0 opacity-80" aria-hidden="true" />
			</a>
		</li>
		<li>
			<a
				href={resolve('/puzzle/rush')}
				class="flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 transition-opacity active:opacity-80 {secondary}"
			>
				<Zap class="size-5 shrink-0" aria-hidden="true" />
				<span class="min-w-0 flex-1">
					<span class="block font-semibold">Puzzle Rush</span>
					<span class="block text-sm text-fg-muted">
						Puzzle beruntun dengan waktu terbatas atau sampai salah tiga kali.
					</span>
				</span>
				<ChevronRight class="size-5 shrink-0 text-fg-muted" aria-hidden="true" />
			</a>
		</li>
	</ul>
</section>
