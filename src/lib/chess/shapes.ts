import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { JUDGMENT_COLOR_VAR, JUDGMENT_GLYPH, type Judgment } from '#lib/analysis/metrics.ts';

const UCI = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

/** Panah hijau untuk langkah UCI berikutnya di garis terbaik; kosong bila tidak ada. */
export function bestMoveShapes(uci: string | undefined): DrawShape[] {
	const match = uci === undefined ? null : UCI.exec(uci);
	return match ? [{ orig: match[1] as Key, dest: match[2] as Key, brush: 'green' }] : [];
}

/** Lingkaran simbol penilaian di pojok kanan atas petak; koordinat petak 0–100. */
function glyphSvg(judgment: Judgment): string {
	const glyph = JUDGMENT_GLYPH[judgment];
	const size = glyph.length > 1 ? 52 : 64;
	return (
		`<g transform="translate(66 -10) scale(0.42)">` +
		`<circle cx="50" cy="50" r="50" style="fill: var(${JUDGMENT_COLOR_VAR[judgment]})"/>` +
		`<text x="50" y="52" text-anchor="middle" dominant-baseline="central" font-size="${size}" ` +
		`font-weight="700" font-family="system-ui, sans-serif" style="fill: var(--judgment-fg)">` +
		`${glyph}</text></g>`
	);
}

/** Simbol penilaian di petak tujuan langkah yang dinilai; kosong bila tidak ada langkah. */
export function judgmentShapes(
	judgment: Judgment,
	lastMove: readonly Key[] | undefined
): DrawShape[] {
	const dest = lastMove?.[1];
	return dest ? [{ orig: dest, customSvg: { html: glyphSvg(judgment) } }] : [];
}
