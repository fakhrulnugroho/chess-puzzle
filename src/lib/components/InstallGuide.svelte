<script lang="ts">
	import { Share, SquarePlus } from '@lucide/svelte';
	import { install } from '#lib/install.svelte.ts';

	// Safari iOS tidak punya API install, jadi pengguna dipandu lewat menu Bagikan.
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (!dialog) return;
		if (install.guideOpen && !dialog.open) dialog.showModal();
		else if (!install.guideOpen && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	onclose={() => (install.guideOpen = false)}
	aria-labelledby="install-guide-title"
	class="m-auto w-[min(100%-2rem,20rem)] rounded-xl border border-border bg-surface-raised p-4 text-fg shadow-lg backdrop:bg-black/40"
>
	<h2 id="install-guide-title" class="font-semibold">Pasang di layar utama</h2>
	<ol class="mt-3 flex flex-col gap-3 text-sm">
		<li class="flex items-start gap-3">
			<Share class="size-5 shrink-0 text-accent" aria-hidden="true" />
			<span>Ketuk tombol <strong>Bagikan</strong> di bilah browser.</span>
		</li>
		<li class="flex items-start gap-3">
			<SquarePlus class="size-5 shrink-0 text-accent" aria-hidden="true" />
			<span>
				Pilih <strong>Tambahkan ke Layar Utama</strong>, lalu ketuk <strong>Tambah</strong>.
			</span>
		</li>
	</ol>
	<form method="dialog" class="mt-4">
		<button
			class="flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-surface text-sm font-medium transition-opacity active:opacity-80"
		>
			Mengerti
		</button>
	</form>
</dialog>
