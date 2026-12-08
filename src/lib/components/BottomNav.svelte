<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { activeHref, navItems } from '#lib/nav.ts';

	const current = $derived(activeHref(page.url.pathname, navItems));
</script>

<!-- Navigasi utama di semua ukuran layar, selebar kolom aplikasi. Tinggi = --app-nav-h. -->
<nav
	aria-label="Navigasi utama"
	class="fixed inset-x-0 bottom-0 z-40 app-column border-t border-border bg-surface-raised/90 px-safe pb-safe backdrop-blur-md app-chrome md:border-x"
>
	<ul class="grid" style:grid-template-columns="repeat({navItems.length}, minmax(0, 1fr))">
		{#each navItems as item (item.href)}
			{@const active = item.href === current}
			<li>
				<a
					href={resolve(item.href)}
					aria-current={active ? 'page' : undefined}
					class="flex min-h-(--app-nav-h) flex-col items-center justify-center gap-1 text-xs font-medium transition-colors {active
						? 'text-accent'
						: 'text-fg-muted active:text-fg'}"
				>
					<item.icon class="size-6" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
					<span>{item.label}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>
