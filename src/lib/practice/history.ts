// Penyusunan tampilan halaman riwayat sesi dari `practice-history`, dipisah dari komponen agar
// bisa dites.

import type { HistoryResult, HistoryRun, PracticeHistory } from '#lib/api/practice.ts';

/**
 * Hasil satu puzzle di satu run:
 * - `clean`: terpecahkan tanpa langkah salah;
 * - `recovered`: terpecahkan setelah langkah salah;
 * - `failed`: dilewati;
 * - `pending`: belum dijawab (run masih berjalan atau ditinggalkan);
 * - `absent`: puzzle tidak ada di run itu (isi sesi berubah).
 */
export type ResultOutcome = 'clean' | 'recovered' | 'failed' | 'pending' | 'absent';

/**
 * Sorotan puzzle dari dua run `completed` terakhir yang memuatnya:
 * - `struggling`: keduanya tidak bersih;
 * - `worsening`: hasil terakhir lebih buruk dari sebelumnya;
 * - `improving`: hasil terakhir lebih baik dari sebelumnya.
 */
export type PuzzleHighlight = 'struggling' | 'worsening' | 'improving';

export const HIGHLIGHTS: readonly PuzzleHighlight[] = ['struggling', 'worsening', 'improving'];

export function resultOutcome(result: HistoryResult | null): ResultOutcome {
	if (!result) return 'absent';
	if (result.status === 'pending') return 'pending';
	if (result.status === 'skipped') return 'failed';
	return result.first_try ? 'clean' : 'recovered';
}

const CLEAN_SCORE = 2;
/** Skor untuk membandingkan hasil; `pending` dan `absent` tidak dinilai. */
const SCORE: Partial<Record<ResultOutcome, number>> = {
	clean: CLEAN_SCORE,
	recovered: 1,
	failed: 0
};

/**
 * Sorotan satu puzzle. `outcomes` sejajar dengan `runs` (terbaru dulu). Hanya run `completed`
 * yang dihitung, sama seperti trend: run berjalan atau ditinggalkan belum mencerminkan hasil
 * utuh. Run dengan isi sesi berubah tetap dihitung karena hasilnya dicocokkan lewat `puzzle_id`.
 * `null` bila belum ada dua hasil untuk dibandingkan, atau hasilnya tidak berubah.
 */
export function puzzleHighlight(
	outcomes: readonly ResultOutcome[],
	runs: readonly Pick<HistoryRun, 'status'>[]
): PuzzleHighlight | null {
	const scores: number[] = [];
	for (let i = 0; i < runs.length && scores.length < 2; i++) {
		const score = SCORE[outcomes[i]];
		if (runs[i].status === 'completed' && score !== undefined) scores.push(score);
	}
	if (scores.length < 2) return null;
	const [latest, previous] = scores;
	if (latest < CLEAN_SCORE && previous < CLEAN_SCORE) return 'struggling';
	if (latest < previous) return 'worsening';
	if (latest > previous) return 'improving';
	return null;
}

export interface RunMarkers {
	abandoned: boolean;
	running: boolean;
	/** Isi puzzle run berbeda dari isi sesi saat ini. */
	changed: boolean;
}

export function runMarkers(run: Pick<HistoryRun, 'status' | 'hash_matches_current'>): RunMarkers {
	return {
		abandoned: run.status === 'abandoned',
		running: run.status === 'running',
		changed: !run.hash_matches_current
	};
}

export interface RunWindow {
	/** Offset yang sudah dibatasi ke rentang yang sah. */
	offset: number;
	/** Indeks `runs` yang tampil: `[start, end)`. */
	start: number;
	end: number;
	/** Ada run yang lebih baru di sebelum jendela. */
	hasNewer: boolean;
	/** Ada run yang lebih lama di sesudah jendela. */
	hasOlder: boolean;
}

/**
 * Potongan run yang tampil di matriks: `size` run mulai dari indeks `offset` (0 = terbaru).
 * Offset di luar rentang digeser ke batas terdekat.
 */
export function runWindow(total: number, offset: number, size: number): RunWindow {
	const width = Math.max(1, Math.floor(size));
	const maxOffset = Math.max(0, total - width);
	const start = Math.min(Math.max(0, Math.floor(offset)), maxOffset);
	const end = Math.min(total, start + width);
	return { offset: start, start, end, hasNewer: start > 0, hasOlder: end < total };
}

export interface HistoryRow {
	position: number;
	puzzleId: string;
	set: string;
	/** Sejajar dengan `runs`. */
	outcomes: ResultOutcome[];
	highlight: PuzzleHighlight | null;
}

export interface HistoryView {
	rows: HistoryRow[];
	/** Jumlah puzzle per sorotan. */
	counts: Record<PuzzleHighlight, number>;
}

export function buildHistoryView(history: Pick<PracticeHistory, 'runs' | 'puzzles'>): HistoryView {
	const counts: Record<PuzzleHighlight, number> = { struggling: 0, worsening: 0, improving: 0 };
	const rows = history.puzzles.map((puzzle) => {
		// `results` bisa lebih pendek dari `runs` (sesi tanpa run membalas `results: []`).
		const outcomes = history.runs.map((_, i) => resultOutcome(puzzle.results[i] ?? null));
		const highlight = puzzleHighlight(outcomes, history.runs);
		if (highlight) counts[highlight]++;
		return {
			position: puzzle.position,
			puzzleId: puzzle.puzzle_id,
			set: puzzle.set,
			outcomes,
			highlight
		};
	});
	return { rows, counts };
}

/** Nomor urut run di sesi, mulai 1 untuk yang terlama. `index` adalah indeks di `runs` (terbaru dulu). */
export function runOrdinal(index: number, total: number): number {
	return total - index;
}

/** `2026-12-05T11:24:51+07:00` → `5 Des 2026, 11.24` (zona waktu perangkat). */
export function formatRunDate(iso: string, timeZone?: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '–';
	return new Intl.DateTimeFormat('id-ID', {
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		timeZone
	}).format(date);
}

/** Tanggal singkat untuk kepala kolom matriks, mis. `5 Des`. */
export function formatRunDay(iso: string, timeZone?: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '–';
	return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone }).format(
		date
	);
}
