/** Hasil satu puzzle dalam practice run; nama field mengikuti kontrak API. */
export type PuzzleResult = {
	status: 'solved' | 'skipped';
	/** `true` hanya bila terpecahkan tanpa langkah salah dan tanpa "Ulangi". */
	first_try: boolean;
	/** Semua langkah salah pada puzzle ini, termasuk sesudah "Ulangi". */
	wrong_moves: number;
	/** Lama bermain dalam milidetik, tanpa waktu selama tab tersembunyi. */
	duration_ms: number;
};

/** Hasil untuk puzzle yang datanya rusak sehingga tidak bisa dimainkan. */
export function invalidPuzzleResult(): PuzzleResult {
	return { status: 'skipped', first_try: false, wrong_moves: 0, duration_ms: 0 };
}

/**
 * Pencatat satu percobaan puzzle: langkah salah, "Ulangi", dan timer yang bisa dijeda.
 * Waktu `now` (milidetik) disuntikkan pemanggil agar bisa dites. Sesudah `finish()`,
 * hasilnya beku dan pemanggilan lain diabaikan.
 */
export class PuzzleAttempt {
	#wrongMoves = 0;
	#retried = false;
	/** Waktu berjalan yang sudah terkumpul sampai jeda terakhir. */
	#elapsed = 0;
	/** Awal segmen yang sedang berjalan; `null` saat dijeda. */
	#since: number | null;
	#result: PuzzleResult | null = null;

	constructor(now: number, hidden = false) {
		this.#since = hidden ? null : now;
	}

	get result(): PuzzleResult | null {
		return this.#result;
	}

	recordWrong(): void {
		if (!this.#result) this.#wrongMoves++;
	}

	recordRetry(): void {
		if (!this.#result) this.#retried = true;
	}

	pause(now: number): void {
		if (this.#result || this.#since === null) return;
		this.#elapsed += Math.max(0, now - this.#since);
		this.#since = null;
	}

	resume(now: number): void {
		if (this.#result || this.#since !== null) return;
		this.#since = now;
	}

	finish(status: PuzzleResult['status'], now: number): PuzzleResult {
		if (this.#result) return this.#result;
		this.pause(now);
		this.#result = {
			status,
			first_try: status === 'solved' && this.#wrongMoves === 0 && !this.#retried,
			wrong_moves: this.#wrongMoves,
			duration_ms: Math.round(this.#elapsed)
		};
		return this.#result;
	}
}

/**
 * Hasil saat puzzle dilewati: dari percobaan yang berjalan bila ada, atau hasil puzzle rusak
 * bila percobaan belum pernah dimulai.
 */
export function skippedResult(attempt: PuzzleAttempt | null, now: number): PuzzleResult {
	return attempt ? attempt.finish('skipped', now) : invalidPuzzleResult();
}
