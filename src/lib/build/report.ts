// Laporan build untuk ditinjau manusia: berapa baris, berapa puzzle per koleksi, dan opening di
// bawah batas yang akan masuk lebih dulu bila dump diperbarui.

import type { BuildResult } from './pipeline.ts';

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
