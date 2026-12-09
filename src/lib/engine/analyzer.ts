// Analisis partai penuh dengan Stockfish di Web Worker: tiap posisi dicari berurutan dengan batas
// node tetap, satu thread, dan hash dibersihkan sebelum tiap posisi, supaya partai yang sama
// selalu menghasilkan evaluasi yang sama (aturan yang sama dengan analisis di api).

import { Chess } from 'chess.js';
import type { EngineEval } from '#lib/api/ranked.ts';
import { parseBestMove, parseScore, whiteEval } from './uci.ts';

/** Node per posisi. Mengubahnya (atau engine) berarti `ANALYSIS_VERSION` harus ikut berubah. */
export const ANALYSIS_NODES = 200_000;
/** Ukuran tabel hash engine (MB). */
export const ENGINE_HASH_MB = 16;
/** Batas waktu engine siap (unduh wasm + handshake UCI). */
export const ENGINE_READY_TIMEOUT_MS = 30_000;
/** Batas waktu satu posisi, supaya engine yang macet menggagalkan analisis, bukan menggantungnya. */
export const POSITION_TIMEOUT_MS = 60_000;

/** Bagian Worker yang dipakai analyzer; diganti worker palsu di test. */
export interface EngineWorker {
	postMessage(message: string): void;
	onmessage: ((event: { data: unknown }) => void) | null;
	onerror: ((event: { message?: string }) => void) | null;
	terminate(): void;
}

/** Analisis dibatalkan lewat `AbortSignal`. */
export class AnalysisAbortedError extends Error {
	constructor() {
		super('Analisis dibatalkan.');
		this.name = 'AnalysisAbortedError';
	}
}

/** Engine gagal dimuat, tidak merespons, atau memberi keluaran yang tidak terbaca. */
export class EngineError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'EngineError';
	}
}

export interface AnalyzeOptions {
	signal?: AbortSignal;
	/** Dipanggil sesudah tiap posisi selesai: `done` dari `total` posisi. */
	onProgress?: (done: number, total: number) => void;
	nodes?: number;
	timeouts?: { ready?: number; position?: number };
}

export interface GameEvaluation {
	/** Satu per posisi, dari sudut putih: `evals[0]` posisi awal. */
	evals: EngineEval[];
	/** Langkah terbaik (UCI) tiap posisi; `''` bila tidak ada. */
	best: string[];
}

/** Antrean baris keluaran worker yang bisa ditunggu satu per satu. */
class Session {
	#worker: EngineWorker;
	#lines: string[] = [];
	#error: EngineError | null = null;
	#wake: (() => void) | null = null;

	constructor(worker: EngineWorker) {
		this.#worker = worker;
		worker.onmessage = (event) => {
			if (typeof event.data !== 'string') return;
			this.#lines.push(event.data);
			this.#wake?.();
		};
		worker.onerror = (event) => {
			this.#error = new EngineError(event.message || 'Engine gagal dimuat.');
			this.#wake?.();
		};
	}

	send(...commands: string[]) {
		for (const command of commands) this.#worker.postMessage(command);
	}

	/** Baca baris sampai `onLine` mengembalikan true. */
	async readUntil(
		onLine: (line: string) => boolean,
		timeoutMs: number,
		timeoutMessage: string,
		signal?: AbortSignal
	) {
		const deadline = Date.now() + timeoutMs;
		for (;;) {
			if (signal?.aborted) throw new AnalysisAbortedError();
			if (this.#error) throw this.#error;
			const line = this.#lines.shift();
			if (line !== undefined) {
				if (onLine(line)) return;
				continue;
			}
			await this.#next(deadline - Date.now(), timeoutMessage, signal);
		}
	}

	/** Tunggu baris berikutnya, galat worker, atau pembatalan. */
	#next(remainingMs: number, timeoutMessage: string, signal?: AbortSignal): Promise<void> {
		return new Promise((resolve, reject) => {
			if (remainingMs <= 0) {
				reject(new EngineError(timeoutMessage));
				return;
			}
			const done = () => {
				clearTimeout(timer);
				signal?.removeEventListener('abort', done);
				this.#wake = null;
				resolve();
			};
			const timer = setTimeout(() => {
				signal?.removeEventListener('abort', done);
				this.#wake = null;
				reject(new EngineError(timeoutMessage));
			}, remainingMs);
			signal?.addEventListener('abort', done, { once: true });
			this.#wake = done;
		});
	}
}

/**
 * Evaluasi akhir permainan yang tidak perlu engine: skakmat (pihak giliran sudah mat) atau remis
 * mati (stalemate, materi tidak cukup). `null` bila partai masih bisa dilanjutkan.
 */
export function terminalEval(chess: Chess): EngineEval | null {
	if (chess.isCheckmate()) return { mate: 0 };
	if (chess.isStalemate() || chess.isInsufficientMaterial()) return { cp: 0 };
	return null;
}

/**
 * Evaluasi semua posisi partai `moves` (UCI dari posisi awal). Worker dibuat di sini dan selalu
 * dihentikan sesudahnya. Melempar `AnalysisAbortedError` bila dibatalkan, `EngineError` bila engine
 * bermasalah, dan galat biasa bila langkahnya tidak bisa dimainkan.
 */
export async function analyzeGame(
	createWorker: () => EngineWorker,
	moves: readonly string[],
	options: AnalyzeOptions = {}
): Promise<GameEvaluation> {
	const { signal, onProgress } = options;
	const nodes = options.nodes ?? ANALYSIS_NODES;
	const readyTimeout = options.timeouts?.ready ?? ENGINE_READY_TIMEOUT_MS;
	const positionTimeout = options.timeouts?.position ?? POSITION_TIMEOUT_MS;

	// Dimainkan ulang lebih dulu: langkah yang tidak sah ketahuan sebelum engine dimuat.
	const chess = new Chess();
	for (const uci of moves) {
		chess.move({
			from: uci.slice(0, 2),
			to: uci.slice(2, 4),
			promotion: uci.slice(4) || undefined
		});
	}
	const finalEval = terminalEval(chess);
	if (signal?.aborted) throw new AnalysisAbortedError();

	const total = moves.length + 1;
	const evals: EngineEval[] = [];
	const best: string[] = [];
	const worker = createWorker();
	const session = new Session(worker);
	try {
		session.send('uci');
		await session.readUntil(
			(line) => line === 'uciok',
			readyTimeout,
			'Engine tidak merespons.',
			signal
		);
		session.send(`setoption name Hash value ${ENGINE_HASH_MB}`, 'isready');
		await session.readUntil(
			(line) => line === 'readyok',
			readyTimeout,
			'Engine tidak merespons.',
			signal
		);

		for (let ply = 0; ply < total; ply++) {
			if (ply === moves.length && finalEval) {
				evals.push(finalEval);
				best.push('');
			} else {
				session.send('ucinewgame', 'isready');
				await session.readUntil(
					(line) => line === 'readyok',
					positionTimeout,
					'Engine macet.',
					signal
				);
				const played = moves.slice(0, ply).join(' ');
				session.send(`position startpos${played ? ` moves ${played}` : ''}`, `go nodes ${nodes}`);
				// Skor terakhir sebelum `bestmove` yang dipakai, termasuk skor batas.
				const found: { score: EngineEval | null; move: string } = { score: null, move: '' };
				await session.readUntil(
					(line) => {
						const info = parseScore(line);
						if (info) found.score = info.score;
						const bestMove = parseBestMove(line);
						if (bestMove === null) return false;
						found.move = bestMove;
						return true;
					},
					positionTimeout,
					'Engine macet.',
					signal
				);
				if (found.score === null) throw new EngineError('Engine tidak memberi skor.');
				evals.push(whiteEval(found.score, ply));
				best.push(found.move);
			}
			onProgress?.(ply + 1, total);
		}
		return { evals, best };
	} finally {
		worker.onmessage = null;
		worker.onerror = null;
		worker.terminate();
	}
}
