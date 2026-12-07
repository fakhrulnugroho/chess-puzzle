// Baris dump puzzle Lichess: pembacaan kolom, fase permainan, warna pemain, dan urutan seleksi.

import type { KeepFilter } from './config.ts';

/** Kolom dump yang dipakai; kolom lain (mis. `GameUrl`, `DailyDate`) diabaikan. */
export const COLUMNS = [
	'PuzzleId',
	'FEN',
	'Moves',
	'Rating',
	'RatingDeviation',
	'Popularity',
	'NbPlays',
	'Themes',
	'OpeningTags'
] as const;

export interface LichessRow {
	id: string;
	fen: string;
	/** Langkah UCI dipisah spasi; yang pertama adalah langkah lawan. */
	moves: string;
	rating: number;
	ratingDeviation: number;
	popularity: number;
	plays: number;
	themes: string;
	openingTags: string;
}

/** Baris yang tidak bisa dibaca atau puzzle yang tidak bisa dikonversi. */
export interface Reject {
	id: string;
	reason: string;
}

export type Phase = 'opening' | 'middlegame' | 'endgame';

/** Warna pemain: sisi yang tidak jalan di FEN sumber. Nilainya indeks set opening. */
export const WHITE = 0;
export const BLACK = 1;

/** Pecah teks di spasi, dengan spasi berurutan dihitung satu dan kosong dibuang. */
export function fields(text: string): string[] {
	return text.split(/\s+/).filter(Boolean);
}

/** Urut byte untuk string ASCII, bukan urutan locale. */
export function compare(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

/** Slug: huruf kecil dan angka, dipisah `-`. */
export function slugify(text: string): string {
	return text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

const INTEGER = /^[+-]?\d+$/;

function integer(value: string | undefined, column: string): number {
	if (value === undefined || !INTEGER.test(value)) {
		throw new Error(`kolom ${column}: "${value ?? ''}" bukan bilangan bulat`);
	}
	return Number(value);
}

/**
 * Pembaca baris dari header dump. Kolom dicari menurut nama, jadi urutannya bebas dan kolom
 * tambahan tidak mengganggu. Dump Lichess tidak memakai tanda kutip; baris berkutip menggagalkan
 * pembacaan daripada dibaca keliru.
 */
export function createRowParser(header: string): (line: string) => LichessRow {
	const names = header
		.replace(/^\uFEFF/, '')
		.replace(/\r$/, '')
		.split(',');
	const index = new Map(names.map((name, i) => [name, i]));
	for (const name of COLUMNS) {
		if (!index.has(name)) throw new Error(`header tidak punya kolom "${name}"`);
	}
	const at = (name: (typeof COLUMNS)[number]) => index.get(name)!;
	const [id, fen, moves, rating, deviation, popularity, plays, themes, tags] = COLUMNS.map(at);
	const width = names.length;

	return (line) => {
		if (line.includes('"')) throw new Error('baris berkutip tidak didukung');
		const fields = line.split(',');
		if (fields.length !== width) {
			throw new RowError(fields[id] ?? '', `${fields.length} kolom, seharusnya ${width}`);
		}
		try {
			return {
				id: fields[id],
				fen: fields[fen],
				moves: fields[moves],
				rating: integer(fields[rating], 'Rating'),
				ratingDeviation: integer(fields[deviation], 'RatingDeviation'),
				popularity: integer(fields[popularity], 'Popularity'),
				plays: integer(fields[plays], 'NbPlays'),
				themes: fields[themes],
				openingTags: fields[tags]
			};
		} catch (error) {
			throw new RowError(fields[id], (error as Error).message, error);
		}
	};
}

/** Baris yang tidak utuh; dilaporkan dan dilewati, tidak menggagalkan build. */
export class RowError extends Error {
	readonly id: string;
	constructor(id: string, message: string, cause?: unknown) {
		super(message, { cause });
		this.name = 'RowError';
		this.id = id;
	}
}

/** Puzzle lolos filter kualitas. */
export function keep(filter: KeepFilter, row: LichessRow): boolean {
	return (
		row.rating >= filter.rating.min &&
		row.rating <= filter.rating.max &&
		row.ratingDeviation <= filter.maxRatingDeviation &&
		row.popularity >= filter.minPopularity &&
		row.plays >= filter.minPlays
	);
}

/** Fase permainan dari tema; Lichess memberi tepat satu per puzzle. */
export function phaseOf(themes: string): Phase | '' {
	const list = fields(themes);
	for (const phase of ['opening', 'middlegame', 'endgame'] as const) {
		if (list.includes(phase)) return phase;
	}
	return '';
}

/** Warna pemain, atau `null` bila FEN tidak punya sisi yang jalan. */
export function colourOf(fen: string): typeof WHITE | typeof BLACK | null {
	const turn = fields(fen)[1];
	if (turn === 'w') return BLACK;
	if (turn === 'b') return WHITE;
	return null;
}

/**
 * Urutan seleksi kandidat: paling populer, lalu paling banyak dimainkan, lalu ID terkecil, supaya
 * urutannya total.
 */
export function better(a: LichessRow, b: LichessRow): number {
	if (a.popularity !== b.popularity) return b.popularity - a.popularity;
	if (a.plays !== b.plays) return b.plays - a.plays;
	return compare(a.id, b.id);
}
