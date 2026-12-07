import { MaiaClient, isModelCached } from './client.ts';

export type ModelState = 'checking' | 'idle' | 'loading' | 'ready' | 'error';

/**
 * Model Maia di perangkat ini: dicek di cache, diunduh atas persetujuan user, lalu dimuat ke
 * worker. Dibuat per halaman dan dihentikan lewat `terminate()` saat halaman dilepas.
 */
export class MaiaModel {
	state = $state<ModelState>('checking');
	progress = $state.raw<{ received: number; total: number } | null>(null);
	error = $state('');
	#client: MaiaClient | null = null;
	/** `terminate()` sudah dipanggil: `prepare()` dan `load()` tidak boleh membuat worker lagi. */
	#disposed = false;

	/** Worker Maia; hanya bisa dipakai bila `state` adalah `ready`. */
	get client(): MaiaClient | null {
		return this.state === 'ready' ? this.#client : null;
	}

	/** Model yang sudah ada di cache langsung dimuat; unduhan pertama menunggu persetujuan. */
	async prepare() {
		const cached = await isModelCached();
		if (this.#disposed || this.state !== 'checking') return;
		if (cached) await this.load();
		else this.state = 'idle';
	}

	async load() {
		if (this.#disposed) return;
		this.#client ??= new MaiaClient();
		this.state = 'loading';
		this.progress = null;
		this.error = '';
		try {
			await this.#client.load((received, total) => (this.progress = { received, total }));
			this.state = 'ready';
		} catch (e) {
			this.state = 'error';
			this.error = e instanceof Error ? e.message : String(e);
		}
	}

	terminate() {
		this.#disposed = true;
		this.#client?.terminate();
		this.#client = null;
	}
}
