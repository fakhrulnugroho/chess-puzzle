// Laporan build untuk ditinjau manusia: stok per band, puzzle yang diambil per koleksi dan band,
// berkas band, opening di bawah batas yang akan masuk lebih dulu bila dump diperbarui, dan pool rush.

import type { BandTally } from './lichess.ts';
import type { BuildResult } from './pipeline.ts';
import { BLACK, WHITE } from './row.ts';
import type { StockResult } from './stock.ts';

const total = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0);

/** Baris teks dengan kolom rata; `right` menandai kolom yang rata kanan. */
function table(rows: string[][], right: number[]): string[] {
	const widths = rows[0].map((_, col) => Math.max(...rows.map((row) => row[col].length)));
	return rows.map((row) =>
		row
			.map((cell, col) =>
				right.includes(col) ? cell.padStart(widths[col]) : cell.padEnd(widths[col])
			)
			.join('  ')
			.trimEnd()
	);
}

/** Indeks kolom mulai `first`: kolom angka, rata kanan. */
const numericFrom = (rows: string[][], first: number) =>
	rows[0].map((_, col) => col).filter((col) => col >= first);

/** Rincian baris dump per band: sebelum filter, lolos filter, dan menurut fase. */
function bandSummary(bands: number[], tallies: BandTally[]): string[] {
	const rows = [
		['BAND', 'BARIS', 'LOLOS', 'OPENING', 'MIDDLEGAME', 'ENDGAME', 'TANPA FASE', 'DIABAIKAN']
	];
	tallies.forEach((tally, i) => {
		rows.push([
			String(bands[i]),
			...[
				tally.rows,
				tally.kept,
				tally.opening,
				tally.middlegame,
				tally.endgame,
				tally.noPhase,
				tally.ignored
			].map(String)
		]);
	});
	return table(rows, numericFrom(rows, 1));
}

/** Opening tepat di bawah batas `takeTop`, dengan jumlah kandidat per warna di semua band. */
function belowCut(openings: StockResult['belowCut']): string[] {
	if (openings.length === 0) return [];
	const rows = [['DI BAWAH BATAS', 'PUTIH', 'HITAM', 'TAG']];
	for (const opening of openings) {
		const colour = (side: number) => String(total(opening.counts.map((band) => band[side])));
		rows.push([opening.slug, colour(WHITE), colour(BLACK), opening.tag || '(grup)']);
	}
	return [...table(rows, [1, 2]), ''];
}

export function formatReport(result: BuildResult, verbose = false): string[] {
	const { lichess, rushBuild, dataset } = result;
	const bands = result.bands.map(String);
	const lines: string[] = [
		`baris ${result.rows}, rusak ${result.malformed.length}, di luar rentang band ${result.outOfRange}`,
		'',
		...bandSummary(result.bands, result.tallies),
		''
	];

	const rows = [['KOLEKSI', 'JATAH/BAND', ...bands, 'TERAMBIL', 'DITOLAK', 'KE SISA']];
	const kept = result.bands.map(() => 0);
	let rejected = 0;
	let merged = 0;
	for (const report of lichess.reports) {
		report.kept.forEach((n, i) => (kept[i] += n));
		rejected += report.rejects.length;
		merged += report.merged;
		rows.push([
			report.slug,
			String(report.quota),
			...report.kept.map(String),
			String(total(report.kept)),
			String(report.rejects.length),
			String(report.merged)
		]);
	}
	rows.push([
		'TOTAL',
		'',
		...kept.map(String),
		String(total(kept)),
		String(rejected),
		String(merged)
	]);
	lines.push(...table(rows, numericFrom(rows, 1)), '');

	lines.push(...belowCut(lichess.belowCut));

	const files = [['BERKAS BAND', 'PUZZLE', 'KB']];
	for (const band of dataset.catalog.bands) {
		files.push([band.file, String(band.total), (band.bytes / 1024).toFixed(0)]);
	}
	lines.push(...table(files, [1, 2]), '');

	const rush = [
		['BUCKET RUSH', 'JATAH', 'KANDIDAT', 'LEWAT BATAS TEMA', 'DITOLAK', 'TEMA TERBANYAK']
	];
	for (const bucket of rushBuild.reports) {
		rush.push([
			bucket.name,
			String(bucket.quota),
			String(bucket.candidates),
			String(bucket.overCap),
			String(bucket.rejects.length),
			bucket.themes
				.slice(0, 3)
				.map(([theme, count]) => `${theme} ${count}`)
				.join(', ')
		]);
	}
	lines.push(...table(rush, [1, 2, 3, 4]));

	if (verbose) {
		lines.push('');
		for (const reject of result.malformed) lines.push(`${reject.id}: ${reject.reason}`);
		for (const report of lichess.reports) {
			for (const reject of report.rejects)
				lines.push(`${report.slug}: ${reject.id}: ${reject.reason}`);
		}
		for (const bucket of rushBuild.reports) {
			for (const reject of bucket.rejects)
				lines.push(`rush ${bucket.name}: ${reject.id}: ${reject.reason}`);
		}
	}
	return lines;
}

/**
 * Laporan `build-data --report-only`: stok puzzle yang lolos filter kualitas per band, untuk
 * menentukan jatah per band. Kolom band diberi nama menurut batas bawahnya.
 */
export function formatStockReport(result: StockResult, verbose = false): string[] {
	const bands = result.bands.map(String);
	const lines: string[] = [
		`baris ${result.rows}, rusak ${result.malformed.length}, di luar rentang band ${result.outOfRange}`,
		'',
		...bandSummary(result.bands, result.tallies),
		''
	];

	for (const [colour, label] of [
		[WHITE, 'OPENING PUTIH'],
		[BLACK, 'OPENING HITAM']
	] as const) {
		const rows = [['#', label, ...bands, 'TOTAL']];
		result.openings.forEach((opening, rank) => {
			const counts = opening.counts.map((band) => band[colour]);
			rows.push([String(rank + 1), opening.slug, ...counts.map(String), String(total(counts))]);
		});
		lines.push(...table(rows, [0, ...numericFrom(rows, 2)]), '');
	}

	lines.push(...belowCut(result.belowCut));

	// Stok dalam kurung di bawah minPerBand: saat build dipindah ke koleksi sisa fasenya.
	const phases = [['KOLEKSI', ...bands, 'TOTAL']];
	for (const phase of result.phases) {
		const counts = phase.counts.map((n, i) => (phase.merged[i] ? `(${n})` : String(n)));
		phases.push([phase.slug, ...counts, String(phase.total)]);
	}
	lines.push(...table(phases, numericFrom(phases, 1)));

	if (verbose) {
		lines.push('');
		for (const reject of result.malformed) lines.push(`${reject.id}: ${reject.reason}`);
	}
	return lines;
}
