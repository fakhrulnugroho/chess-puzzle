// Laporan build untuk ditinjau manusia: berapa baris, berapa puzzle per koleksi, dan opening di
// bawah batas yang akan masuk lebih dulu bila dump diperbarui.

import type { BuildResult } from './pipeline.ts';
import { BLACK, WHITE } from './row.ts';
import type { StockResult } from './stock.ts';

const join = (counts: number[]) => counts.join(' / ');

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

export function formatReport(result: BuildResult, verbose = false): string[] {
	const { lichess, rushBuild } = result;
	const lines: string[] = [
		`baris ${result.rows}, rusak ${result.malformed.length}, lolos keepOnly ${result.kept}, ` +
			`family diabaikan ${result.ignored}, tanpa fase ${result.noPhase}`,
		''
	];

	const rows = [
		['KOLEKSI', 'JATAH', 'KANDIDAT PER SET', 'TERAMBIL PER SET', 'TERAMBIL', 'DITOLAK']
	];
	let limit = 0;
	let kept = 0;
	let rejected = 0;
	for (const report of lichess.reports) {
		const total = report.kept.reduce((sum, n) => sum + n, 0);
		rows.push([
			report.slug,
			String(report.limit),
			join(report.candidates),
			join(report.kept),
			String(total),
			String(report.rejects.length)
		]);
		limit += report.limit;
		kept += total;
		rejected += report.rejects.length;
	}
	rows.push(['TOTAL', String(limit), '', '', String(kept), String(rejected)]);
	lines.push(...table(rows, [1, 4, 5]), '');

	if (lichess.belowCut.length > 0) {
		const below = [['DI BAWAH BATAS', 'KANDIDAT PER SET', 'TAG']];
		for (const opening of lichess.belowCut) {
			below.push([opening.slug, join(opening.perColour), opening.tag || '(grup)']);
		}
		lines.push(...table(below, []), '');
	}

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
		''
	];

	const summary = [
		['BAND', 'BARIS', 'LOLOS', 'OPENING', 'MIDDLEGAME', 'ENDGAME', 'TANPA FASE', 'DIABAIKAN']
	];
	result.tallies.forEach((tally, i) => {
		summary.push([
			bands[i],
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
	lines.push(...table(summary, [1, 2, 3, 4, 5, 6, 7]), '');

	const numeric = bands.map((_, i) => i + 2);
	for (const [colour, label] of [
		[WHITE, 'OPENING PUTIH'],
		[BLACK, 'OPENING HITAM']
	] as const) {
		const rows = [['#', label, ...bands, 'TOTAL']];
		result.openings.forEach((opening, rank) => {
			const counts = opening.counts.map((band) => band[colour]);
			rows.push([
				String(rank + 1),
				opening.slug,
				...counts.map(String),
				String(counts.reduce((total, n) => total + n, 0))
			]);
		});
		lines.push(...table(rows, [0, ...numeric, bands.length + 2]), '');
	}

	if (result.belowCut.length > 0) {
		const below = [['DI BAWAH BATAS', 'PUTIH', 'HITAM', 'TAG']];
		for (const opening of result.belowCut) {
			const colour = (side: number) =>
				String(opening.counts.reduce((total, band) => total + band[side], 0));
			below.push([opening.slug, colour(WHITE), colour(BLACK), opening.tag || '(grup)']);
		}
		lines.push(...table(below, [1, 2]), '');
	}

	const phases = [['KOLEKSI', ...bands, 'TOTAL']];
	for (const phase of result.phases) {
		phases.push([phase.slug, ...phase.counts.map(String), String(phase.total)]);
	}
	lines.push(...table(phases, [...numeric.map((col) => col - 1), bands.length + 1]));

	if (verbose) {
		lines.push('');
		for (const reject of result.malformed) lines.push(`${reject.id}: ${reject.reason}`);
	}
	return lines;
}
