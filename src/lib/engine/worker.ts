// Worker Stockfish 19 lite single-threaded dari paket npm `stockfish` (GPL-3.0). Build ini tidak
// butuh SharedArrayBuffer, jadi jalan tanpa header COOP/COEP. Berkas .js-nya classic worker yang
// berbicara UCI lewat postMessage, dan membaca lokasi .wasm dari hash URL worker-nya sendiri.

import engineUrl from 'stockfish/bin/stockfish-19-lite-single.js?url';
import wasmUrl from 'stockfish/bin/stockfish-19-lite-single.wasm?url';
import type { EngineWorker } from './analyzer.ts';

/** Nama dan lisensi engine, untuk atribusi di UI. */
export const ENGINE_NAME = 'Stockfish 19 lite';
export const ENGINE_SOURCE_URL = 'https://github.com/nmrugg/stockfish.js';

/** Buat worker Stockfish. Hanya di browser. */
export function createStockfishWorker(): EngineWorker {
	const script = new URL(engineUrl, location.href).href;
	const wasm = new URL(wasmUrl, location.href).href;
	// Worker tidak dibuat langsung dari berkas engine: hash URL-nya hilang bila skrip itu dilayani
	// dari precache service worker atau cache browser, dan engine lalu mencari .wasm bernama sama
	// dengan berkas .js-nya (404, karena hash nama keduanya berbeda). Worker dimulai dari blob yang
	// memuat engine lewat importScripts; URL blob selalu baru, jadi hash-nya selalu utuh.
	const bootstrap = new Blob([`importScripts(${JSON.stringify(script)});`], {
		type: 'text/javascript'
	});
	const blobUrl = URL.createObjectURL(bootstrap);
	const worker = new Worker(`${blobUrl}#${encodeURIComponent(wasm)}`);
	return {
		postMessage: (message) => worker.postMessage(message),
		set onmessage(handler: EngineWorker['onmessage']) {
			worker.onmessage = handler;
		},
		get onmessage() {
			return worker.onmessage as EngineWorker['onmessage'];
		},
		set onerror(handler: EngineWorker['onerror']) {
			worker.onerror = handler;
		},
		get onerror() {
			return worker.onerror as EngineWorker['onerror'];
		},
		terminate: () => {
			worker.terminate();
			URL.revokeObjectURL(blobUrl);
		}
	};
}
