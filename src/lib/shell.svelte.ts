import { createContext, type Snippet } from 'svelte';

/**
 * Bagian kerangka aplikasi (`AppShell`) yang bisa diatur halaman: header pengganti dan bottom
 * nav. Dibuat sekali di `+layout.svelte` dan dibagikan lewat context.
 */
export class ShellChrome {
	/** Header pengganti header brand, mis. `TopBar` dengan tombol kembali. `null` = header brand. */
	header = $state.raw<Snippet | null>(null);
	/** `false` menyembunyikan bottom nav, untuk layar bermain (mode fokus). */
	nav = $state(true);
	/** Halaman yang terakhir mengatur kerangka; hanya ia yang boleh mengembalikannya. */
	#owner: object | null = null;

	claim(owner: object, header: Snippet | null, nav: boolean) {
		this.#owner = owner;
		this.header = header;
		this.nav = nav;
	}

	release(owner: object) {
		// Saat pindah halaman, halaman baru bisa mengklaim sebelum halaman lama dilepas.
		if (this.#owner !== owner) return;
		this.#owner = null;
		this.header = null;
		this.nav = true;
	}
}

export const [getShellChrome, setShellChrome] = createContext<ShellChrome>();

/**
 * Dipanggil saat inisialisasi halaman. `options` dibaca ulang setiap state di dalamnya berubah,
 * dan kerangka kembali ke bawaan saat halaman dilepas.
 */
export function useShellChrome(options: () => { header?: Snippet | null; nav?: boolean }) {
	const chrome = getShellChrome();
	const owner = {};
	$effect.pre(() => {
		const { header = null, nav = true } = options();
		chrome.claim(owner, header, nav);
	});
	$effect.pre(() => () => chrome.release(owner));
}
