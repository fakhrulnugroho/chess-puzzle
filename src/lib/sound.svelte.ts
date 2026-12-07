import { asset } from '$app/paths';
import { parseSoundEnabled, SOUND_ENABLED_KEY, SOUND_NAMES, type SoundName } from './sound.ts';

/**
 * Suara dan getar untuk event permainan. Satu instance untuk seluruh aplikasi; diisi `init()` di
 * browser, jadi saat prerender `play()` dan `vibrate()` tidak berbuat apa-apa.
 *
 * Suara diputar lewat Web Audio: buffer di-decode sekali, latensinya kecil, dan beberapa suara
 * bisa bertumpuk (mis. langkah pemain lalu balasan lawan yang cepat). AudioContext baru dibuat
 * pada sentuhan pertama, karena browser menahan audio sebelum ada gesture pengguna.
 */
class FeedbackState {
	/** Suara dan getar aktif; disimpan di localStorage. */
	enabled = $state(true);

	#initialized = false;
	/** Isi berkas suara yang sudah diunduh, menunggu di-decode saat AudioContext ada. */
	#raw = new Map<SoundName, Promise<ArrayBuffer | null>>();
	#buffers = new Map<SoundName, AudioBuffer>();
	#context: AudioContext | null = null;

	init() {
		if (this.#initialized) return;
		this.#initialized = true;

		try {
			this.enabled = parseSoundEnabled(localStorage.getItem(SOUND_ENABLED_KEY));
		} catch {
			// localStorage bisa diblokir (mis. mode privat); pakai default.
		}

		// Unduh sejak awal (ikut precache service worker), supaya suara pertama tidak terlambat.
		for (const name of SOUND_NAMES) {
			this.#raw.set(
				name,
				fetch(asset(`sounds/${name}.ogg`))
					.then((response) => (response.ok ? response.arrayBuffer() : null))
					.catch(() => null)
			);
		}
		addEventListener('pointerdown', () => this.#prepare(), { capture: true, once: true });
	}

	toggle() {
		this.enabled = !this.enabled;
		try {
			localStorage.setItem(SOUND_ENABLED_KEY, this.enabled ? '1' : '0');
		} catch {
			// Pilihan tetap berlaku sampai halaman dimuat ulang.
		}
	}

	/** Putar satu suara. Diam bila dimatikan, belum siap, atau audio tidak tersedia. */
	play(name: SoundName) {
		if (!this.enabled) return;
		const context = this.#prepare();
		const buffer = this.#buffers.get(name);
		if (!context || !buffer) return;
		if (context.state === 'suspended') void context.resume().catch(() => {});
		const source = context.createBufferSource();
		source.buffer = buffer;
		source.connect(context.destination);
		source.start();
	}

	/** Getarkan perangkat bila didukung (Android); diam di perangkat lain. */
	vibrate(pattern: number | readonly number[]) {
		if (!this.enabled || typeof navigator === 'undefined' || !navigator.vibrate) return;
		try {
			navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern]);
		} catch {
			// Getar hanyalah pelengkap.
		}
	}

	/** Buat AudioContext sekali, lalu decode semua suara di latar belakang. */
	#prepare(): AudioContext | null {
		if (this.#context) return this.#context;
		if (!this.#initialized || typeof AudioContext === 'undefined') return null;
		try {
			this.#context = new AudioContext();
		} catch {
			return null;
		}
		const context = this.#context;
		for (const [name, raw] of this.#raw) {
			void raw
				.then((data) => (data ? context.decodeAudioData(data) : null))
				.then((buffer) => {
					if (buffer) this.#buffers.set(name, buffer);
				})
				.catch(() => {});
		}
		return context;
	}
}

export const feedback = new FeedbackState();
