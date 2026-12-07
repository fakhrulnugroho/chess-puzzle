import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { decodePolicy, decodeValue } from './decode.ts';
import { encodePosition } from './encode.ts';
import type { LoadInfo, WorkerRequest, WorkerResponse } from './protocol.ts';

// Tanpa header COOP/COEP tidak ada SharedArrayBuffer, jadi ORT berjalan satu thread.
// Lokasi .wasm diambil dari aset hasil build Vite, bukan dari CDN.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: wasmUrl };

// Tipe global worker tidak ikut tsconfig (lib DOM), jadi cukup dideklarasikan yang dipakai.
const scope = self as unknown as {
	onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
	postMessage(message: WorkerResponse, options?: { transfer?: Transferable[] }): void;
};

const PROGRESS_INTERVAL_MS = 200;

let session: ort.InferenceSession | null = null;
let loading: Promise<LoadInfo> | null = null;

function post(message: WorkerResponse) {
	scope.postMessage(message);
}

/** Cache Storage tidak tersedia di luar secure context (mis. dibuka lewat IP LAN dengan http). */
async function openCache(name: string): Promise<Cache | null> {
	if (!('caches' in self)) return null;
	try {
		return await caches.open(name);
	} catch {
		return null;
	}
}

async function download(id: number, url: string, total: number): Promise<Uint8Array<ArrayBuffer>> {
	const response = await fetch(url);
	if (!response.ok || !response.body) {
		throw new Error(`Gagal mengunduh model: HTTP ${response.status}`);
	}

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let received = 0;
	let lastReport = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		received += value.length;
		const now = performance.now();
		if (now - lastReport >= PROGRESS_INTERVAL_MS) {
			post({ type: 'progress', id, received, total });
			lastReport = now;
		}
	}
	post({ type: 'progress', id, received, total });

	if (received !== total) {
		throw new Error(`Ukuran model ${received} byte, seharusnya ${total} byte`);
	}
	const bytes = new Uint8Array(received);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.length;
	}
	return bytes;
}

async function load(request: Extract<WorkerRequest, { type: 'load' }>): Promise<LoadInfo> {
	const cache = await openCache(request.cacheName);
	const readStart = performance.now();

	let bytes: Uint8Array<ArrayBuffer>;
	let source: LoadInfo['source'];
	let cacheError: string | undefined;

	const cached = await cache?.match(request.url);
	if (cached) {
		bytes = new Uint8Array(await cached.arrayBuffer());
		source = 'cache';
	} else {
		bytes = await download(request.id, request.url, request.bytes);
		source = 'network';
		// Model tetap bisa dipakai di sesi ini walau gagal disimpan; hanya perlu diunduh lagi nanti.
		try {
			await cache?.put(
				request.url,
				new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } })
			);
		} catch (error) {
			cacheError = error instanceof Error ? error.message : String(error);
		}
	}
	const readMs = performance.now() - readStart;

	const sessionStart = performance.now();
	// 'basic', bukan default 'all': fusi agresif ORT menggeser probabilitas langkah dan
	// mengenai bug SimplifiedLayerNormFusion pada model fp16 ini.
	session = await ort.InferenceSession.create(bytes, {
		executionProviders: ['wasm'],
		graphOptimizationLevel: 'basic'
	});
	const sessionMs = performance.now() - sessionStart;

	return {
		source,
		cacheAvailable: cache !== null,
		cacheError,
		bytes: bytes.byteLength,
		readMs,
		sessionMs
	};
}

async function predict(request: Extract<WorkerRequest, { type: 'predict' }>) {
	if (!session) throw new Error('Model belum dimuat');
	const encoded = encodePosition(request.fen);
	const feeds = {
		tokens: new ort.Tensor('float32', encoded.tokens, [1, 64, 12]),
		elo_self: new ort.Tensor('float32', Float32Array.of(request.eloSelf), [1]),
		elo_oppo: new ort.Tensor('float32', Float32Array.of(request.eloOppo), [1])
	};

	const start = performance.now();
	const result = await session.run(feeds);
	const inferenceMs = performance.now() - start;

	return {
		moves: decodePolicy(result.logits_move.data as Float32Array, encoded.legal, encoded.mirrored),
		value: decodeValue(result.logits_value.data as Float32Array, encoded.mirrored),
		inferenceMs
	};
}

scope.onmessage = ({ data: request }) => {
	const task =
		request.type === 'load'
			? // Model hanya dimuat sekali; permintaan berikutnya memakai hasil yang sama.
				(loading ??= load(request)).then((info) => post({ type: 'loaded', id: request.id, info }))
			: predict(request).then((prediction) =>
					post({ type: 'prediction', id: request.id, prediction })
				);

	task.catch((error: unknown) => {
		if (request.type === 'load') loading = null;
		post({
			type: 'error',
			id: request.id,
			message: error instanceof Error ? error.message : String(error)
		});
	});
};
