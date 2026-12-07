import { MODEL_BYTES, MODEL_CACHE_NAME, MODEL_URL } from './config.ts';
import type { LoadInfo, Prediction, WorkerRequest, WorkerResponse } from './protocol.ts';

export type { LoadInfo, Prediction } from './protocol.ts';

type Pending = {
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
	onProgress?: (received: number, total: number) => void;
};

/** Distribusi WorkerRequest tanpa field `id`; id diberikan oleh client. */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;
type RequestBody = WithoutId<WorkerRequest>;

/**
 * Benar bila model sudah tersimpan di Cache Storage, sehingga bisa dimuat tanpa unduhan.
 * Aman dipanggil di mana saja: tanpa Cache Storage (prerender, bukan secure context) hasilnya false.
 */
export async function isModelCached(): Promise<boolean> {
	if (!('caches' in globalThis)) return false;
	try {
		const cache = await caches.open(MODEL_CACHE_NAME);
		return (await cache.match(MODEL_URL)) !== undefined;
	} catch {
		return false;
	}
}

/**
 * Pembungkus worker Maia di thread utama. Worker baru dibuat saat instans dibuat, jadi
 * buat instans hanya di browser (bukan saat prerender), mis. sesudah interaksi pengguna.
 */
export class MaiaClient {
	#worker: Worker;
	#nextId = 1;
	#pending = new Map<number, Pending>();

	constructor() {
		this.#worker = new Worker(new URL('./maia.worker.ts', import.meta.url), { type: 'module' });
		this.#worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.#handle(event.data);
		this.#worker.onerror = (event) =>
			this.#failAll(new Error(event.message || 'Worker Maia gagal'));
	}

	/** Muat model dari cache, atau unduh lebih dulu bila belum ada. */
	load(onProgress?: (received: number, total: number) => void): Promise<LoadInfo> {
		return this.#request(
			{ type: 'load', url: MODEL_URL, bytes: MODEL_BYTES, cacheName: MODEL_CACHE_NAME },
			onProgress
		);
	}

	/** Peluang tiap langkah legal bagi pihak yang giliran pada Elo yang diminta. */
	predict(fen: string, eloSelf: number, eloOppo: number): Promise<Prediction> {
		return this.#request({ type: 'predict', fen, eloSelf, eloOppo });
	}

	terminate() {
		this.#worker.terminate();
		this.#failAll(new Error('Worker Maia dihentikan'));
	}

	#request<T>(body: RequestBody, onProgress?: Pending['onProgress']): Promise<T> {
		const id = this.#nextId++;
		return new Promise<T>((resolve, reject) => {
			this.#pending.set(id, { resolve: resolve as Pending['resolve'], reject, onProgress });
			const message: WorkerRequest = { ...body, id };
			this.#worker.postMessage(message);
		});
	}

	#handle(message: WorkerResponse) {
		const pending = this.#pending.get(message.id);
		if (!pending) return;
		if (message.type === 'progress') {
			pending.onProgress?.(message.received, message.total);
			return;
		}
		this.#pending.delete(message.id);
		if (message.type === 'error') pending.reject(new Error(message.message));
		else if (message.type === 'loaded') pending.resolve(message.info);
		else pending.resolve(message.prediction);
	}

	#failAll(error: Error) {
		for (const pending of this.#pending.values()) pending.reject(error);
		this.#pending.clear();
	}
}
