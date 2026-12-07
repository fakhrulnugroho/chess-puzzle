import type { MovePrediction, ValuePrediction } from './decode.ts';

/** Pesan dari thread utama ke worker Maia. */
export type WorkerRequest =
	| { type: 'load'; id: number; url: string; bytes: number; cacheName: string }
	| { type: 'predict'; id: number; fen: string; eloSelf: number; eloOppo: number };

export type LoadInfo = {
	/** Asal berkas model: Cache Storage atau unduhan baru. */
	source: 'cache' | 'network';
	/** Cache Storage hanya ada di secure context (https atau localhost). */
	cacheAvailable: boolean;
	/** Alasan model gagal disimpan ke cache, bila gagal. */
	cacheError?: string;
	bytes: number;
	readMs: number;
	sessionMs: number;
};

export type Prediction = {
	moves: MovePrediction[];
	value: ValuePrediction;
	inferenceMs: number;
};

/** Pesan dari worker ke thread utama. */
export type WorkerResponse =
	| { type: 'progress'; id: number; received: number; total: number }
	| { type: 'loaded'; id: number; info: LoadInfo }
	| { type: 'prediction'; id: number; prediction: Prediction }
	| { type: 'error'; id: number; message: string };
