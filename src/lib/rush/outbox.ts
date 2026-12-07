// Antrean penyimpanan run Puzzle Rush yang sudah selesai ke IndexedDB (`recordRun` di
// `local.ts`). Payload ditulis sinkron ke localStorage sebelum run berjalan dihapus, dan baru
// dibuang sesudah tersimpan, jadi run tidak hilang walau aplikasi tertutup di tengah jalan atau
// IndexedDB sempat gagal. Simpan ulang aman: run dengan `client_run_id` dan isi sama tidak
// dicatat ganda.

import {
	isRushMode,
	type RecordRushRunRequest,
	type RushPuzzleAttempt,
	type RushRun
} from '#lib/api/puzzle-rush.ts';
import { RushRunRejectedError } from './local.ts';

/** Kunci localStorage run yang belum tersimpan di IndexedDB. */
export const RUSH_PENDING_KEY = 'chess-coach:puzzle-rush-pending';

/** Jeda sebelum simpan ulang ke-n (milidetik); percobaan sesudahnya memakai nilai terakhir. */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000];

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Daftar payload tersimpan; entri yang bentuknya tidak sah dibuang. */
export function parsePending(raw: string | null): RecordRushRunRequest[] {
	if (!raw) return [];
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return [];
	}
	return Array.isArray(data) ? data.filter(isRecordRequest) : [];
}

function isRecordRequest(value: unknown): value is RecordRushRunRequest {
	if (typeof value !== 'object' || value === null) return false;
	const run = value as Record<string, unknown>;
	return (
		typeof run.client_run_id === 'string' &&
		run.client_run_id.length > 0 &&
		isRushMode(run.mode) &&
		typeof run.seed === 'number' &&
		typeof run.started_at === 'string' &&
		typeof run.ended_at === 'string' &&
		Array.isArray(run.puzzles) &&
		run.puzzles.length > 0 &&
		run.puzzles.every(isAttempt)
	);
}

function isAttempt(value: unknown): value is RushPuzzleAttempt {
	if (typeof value !== 'object' || value === null) return false;
	const attempt = value as Record<string, unknown>;
	return (
		typeof attempt.position === 'number' &&
		typeof attempt.puzzle_id === 'string' &&
		typeof attempt.solved === 'boolean' &&
		typeof attempt.duration_ms === 'number'
	);
}

/**
 * Payload yang belum tersimpan. Dibaca ulang dari storage tiap kali agar tab lain ikut terlihat;
 * bila storage tidak bisa dipakai (mis. mode privat), daftar hanya hidup di memori.
 */
export class PendingRuns {
	readonly #storage: KeyValueStorage | null;
	#memory: RecordRushRunRequest[] = [];

	constructor(storage: KeyValueStorage | null) {
		this.#storage = storage;
	}

	list(): RecordRushRunRequest[] {
		if (!this.#storage) return [...this.#memory];
		try {
			return parsePending(this.#storage.getItem(RUSH_PENDING_KEY));
		} catch {
			return [...this.#memory];
		}
	}

	/** Tambahkan payload; payload dengan `client_run_id` yang sama diganti. */
	add(request: RecordRushRunRequest): void {
		const others = this.list().filter((item) => item.client_run_id !== request.client_run_id);
		this.#write([...others, request]);
	}

	remove(clientRunId: string): void {
		this.#write(this.list().filter((item) => item.client_run_id !== clientRunId));
	}

	#write(list: RecordRushRunRequest[]): void {
		this.#memory = list;
		if (!this.#storage) return;
		try {
			if (list.length === 0) this.#storage.removeItem(RUSH_PENDING_KEY);
			else this.#storage.setItem(RUSH_PENDING_KEY, JSON.stringify(list));
		} catch {
			// Tetap tersimpan di memori selama halaman terbuka.
		}
	}
}

/** localStorage bila bisa diakses, atau `null`. */
export function browserStorage(): KeyValueStorage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

export type SenderState = {
	/** Run yang belum tersimpan, termasuk yang sedang disimpan. */
	pending: number;
	/** Penyimpanan terakhir gagal dan sedang menunggu disimpan ulang. */
	retrying: boolean;
};

export interface RushSenderOptions {
	send: (request: RecordRushRunRequest) => Promise<RushRun>;
	storage: KeyValueStorage | null;
	/** Run tersimpan (atau sudah tersimpan sebelumnya dengan isi sama). */
	onSaved?: (request: RecordRushRunRequest, run: RushRun) => void;
	/** Run ditolak (`RushRunRejectedError`); payload-nya dibuang karena tidak akan berhasil. */
	onRejected?: (request: RecordRushRunRequest, error: unknown) => void;
	onChange?: (state: SenderState) => void;
	retryDelays?: readonly number[];
}

/** Menyimpan payload antrean satu per satu sesuai urutan masuk, dengan simpan ulang bertahap. */
export class RushRunSender {
	readonly #options: RushSenderOptions;
	readonly #pending: PendingRuns;
	#sending = false;
	#retrying = false;
	#failures = 0;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#disposed = false;

	constructor(options: RushSenderOptions) {
		this.#options = options;
		this.#pending = new PendingRuns(options.storage);
	}

	get state(): SenderState {
		return { pending: this.#pending.list().length, retrying: this.#retrying };
	}

	/** Masukkan payload ke antrean lalu simpan. */
	enqueue(request: RecordRushRunRequest): void {
		if (this.#disposed) return;
		this.#pending.add(request);
		this.#emit();
		void this.flush();
	}

	/** Simpan semua payload antrean, mis. sisa dari kunjungan sebelumnya. */
	async flush(): Promise<void> {
		if (this.#sending || this.#disposed || this.#timer !== undefined) return;
		this.#sending = true;
		try {
			for (;;) {
				const request = this.#pending.list()[0];
				if (!request || this.#disposed) break;
				try {
					const run = await this.#options.send(request);
					if (this.#disposed) return;
					this.#settle(request);
					this.#options.onSaved?.(request, run);
				} catch (error) {
					if (this.#disposed) return;
					if (!(error instanceof RushRunRejectedError)) {
						this.#scheduleRetry();
						return;
					}
					this.#settle(request);
					console.warn('Run Puzzle Rush ditolak', request, error);
					this.#options.onRejected?.(request, error);
				}
			}
		} finally {
			this.#sending = false;
		}
	}

	/** Hentikan penyimpanan; payload yang belum tersimpan tetap di antrean. */
	dispose(): void {
		this.#disposed = true;
		clearTimeout(this.#timer);
		this.#timer = undefined;
	}

	#settle(request: RecordRushRunRequest): void {
		this.#pending.remove(request.client_run_id);
		this.#failures = 0;
		this.#retrying = false;
		this.#emit();
	}

	#scheduleRetry(): void {
		const delays = this.#options.retryDelays ?? RETRY_DELAYS_MS;
		const delay = delays[Math.min(this.#failures, delays.length - 1)] ?? 0;
		this.#failures++;
		this.#retrying = true;
		this.#emit();
		this.#timer = setTimeout(() => {
			this.#timer = undefined;
			void this.flush();
		}, delay);
	}

	#emit(): void {
		this.#options.onChange?.(this.state);
	}
}
