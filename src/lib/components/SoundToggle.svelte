<script lang="ts">
	import { Volume2, VolumeOff } from '@lucide/svelte';
	import { feedback } from '#lib/sound.svelte.ts';
</script>

<!-- Satu tombol untuk suara dan getar; dipasang di header brand AppShell dan di TopBar. -->
<button
	type="button"
	onclick={() => feedback.toggle()}
	aria-pressed={feedback.enabled}
	aria-label="Suara & getar"
	title={feedback.enabled ? 'Matikan suara & getar' : 'Nyalakan suara & getar'}
	class="flex size-11 shrink-0 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-raised hover:text-fg"
>
	{#if feedback.enabled}
		<Volume2 class="size-5" aria-hidden="true" />
	{:else}
		<VolumeOff class="size-5" aria-hidden="true" />
	{/if}
</button>
