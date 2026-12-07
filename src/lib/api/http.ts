// Tipe galat dan opsi permintaan yang dipakai bersama data lokal. Aplikasi tidak lagi memanggil server.

/** Galat berstatus HTTP. `status` 0 berarti permintaan gagal sebelum ada respons. */
export class ApiError extends Error {
	readonly status: number;
	/** Body JSON respons error bila bisa dibaca, mis. `{ error, active_run_id }`. */
	readonly body: unknown;

	constructor(status: number, message: string, body: unknown = null) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.body = body;
	}
}

export interface RequestOptions {
	signal?: AbortSignal;
}
