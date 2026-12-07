import { detectInstallPlatform, INSTALL_DISMISSED_KEY, type InstallPlatform } from './install.ts';

/**
 * Status install ke layar utama. Satu instance untuk seluruh aplikasi; diisi `init()` di
 * browser, jadi saat prerender semua tampilan install tersembunyi.
 */
class InstallState {
	/** Tawaran install Chromium yang ditahan sampai pengguna menekan tombol. */
	#deferred = $state.raw<BeforeInstallPromptEvent | null>(null);
	/** Aplikasi sedang dibuka sebagai aplikasi terpasang (home screen). */
	standalone = $state(false);
	platform = $state<InstallPlatform>('other');
	/** Kartu ajakan di Beranda sudah ditutup pengguna. */
	cardDismissed = $state(true);
	/** Panduan install iOS sedang terbuka. */
	guideOpen = $state(false);

	#initialized = false;

	/** Ada cara install yang bisa ditawarkan di perangkat ini. */
	get available(): boolean {
		if (this.standalone) return false;
		return this.#deferred !== null || this.platform === 'ios';
	}

	init() {
		if (this.#initialized) return;
		this.#initialized = true;

		this.platform = detectInstallPlatform(
			navigator.userAgent,
			navigator.platform,
			navigator.maxTouchPoints
		);

		const standaloneQuery = matchMedia('(display-mode: standalone)');
		const updateStandalone = () => {
			this.standalone = standaloneQuery.matches || navigator.standalone === true;
		};
		updateStandalone();
		standaloneQuery.addEventListener('change', updateStandalone);

		try {
			this.cardDismissed = localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
		} catch {
			// localStorage bisa diblokir (mis. mode privat); kartu tetap tampil.
			this.cardDismissed = false;
		}

		// Tawaran yang muncul sebelum hydration ditangkap skrip di src/app.html.
		this.#deferred = window.__installPrompt ?? null;
		addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault();
			this.#deferred = event;
		});
		addEventListener('appinstalled', () => {
			this.#deferred = null;
			window.__installPrompt = undefined;
		});
	}

	/** Memicu dialog install bawaan browser, atau membuka panduan iOS. */
	async request() {
		const deferred = this.#deferred;
		if (deferred) {
			// Satu event hanya bisa dipakai sekali; Chromium mengirim yang baru bila masih layak.
			this.#deferred = null;
			window.__installPrompt = undefined;
			await deferred.prompt();
			return;
		}
		if (this.platform === 'ios') this.guideOpen = true;
	}

	dismissCard() {
		this.cardDismissed = true;
		try {
			localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
		} catch {
			// Gagal simpan: kartu tertutup sampai halaman dimuat ulang.
		}
	}
}

export const install = new InstallState();
