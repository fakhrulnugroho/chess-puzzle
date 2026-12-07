// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
/// <reference types="@unplugin-pwa/core/svelte" />
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	/** Event tawaran install PWA; hanya ada di browser Chromium dan belum masuk lib DOM. */
	interface BeforeInstallPromptEvent extends Event {
		prompt(): Promise<void>;
		readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
	}

	interface WindowEventMap {
		beforeinstallprompt: BeforeInstallPromptEvent;
	}

	interface Window {
		/** Tawaran install yang tertangkap skrip di src/app.html sebelum aplikasi hydrate. */
		__installPrompt?: BeforeInstallPromptEvent;
	}

	interface Navigator {
		/** Safari iOS: `true` bila dibuka dari home screen. */
		readonly standalone?: boolean;
	}
}

export {};
