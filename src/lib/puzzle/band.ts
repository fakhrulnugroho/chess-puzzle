// Band rating yang dipilih pengguna untuk latihan sesi, beserta label dan ringkasan band untuk
// ditampilkan. Di UI band disebut "level" dan dinamai menurut bidak tingkatnya (mis. `Gajah 1200`).
// Pilihan disimpan di localStorage perangkat; halaman Puzzle dan detail koleksi menampilkan sesi
// band ini.

import type { BandCatalogFile, CatalogBand } from './band-dataset.ts';

/** Kunci localStorage: batas bawah rating band yang dipilih, mis. `'1200'`. */
export const BAND_KEY = 'chess-coach:band';

/** Band dari nilai tersimpan, atau `null` bila kosong atau tidak sah. */
export function parseBand(value: string | null): number | null {
	if (value === null || !/^[1-9]\d*$/.test(value)) return null;
	const band = Number(value);
	return Number.isSafeInteger(band) ? band : null;
}

/** Band yang dipilih, atau `null` bila belum ada atau localStorage tidak bisa dibaca. */
export function readBand(storage?: Pick<Storage, 'getItem'>): number | null {
	try {
		return parseBand((storage ?? localStorage).getItem(BAND_KEY));
	} catch {
		// localStorage bisa diblokir (mis. mode privat): pengguna memilih ulang.
		return null;
	}
}

/** Simpan band pilihan; gagal menyimpan diabaikan, pilihan tetap berlaku sampai halaman ditutup. */
export function saveBand(band: number, storage?: Pick<Storage, 'setItem'>): void {
	try {
		(storage ?? localStorage).setItem(BAND_KEY, String(band));
	} catch {
		// Lihat `readBand`.
	}
}

/** Label rentang band, mis. `1200–1399`. */
export function bandLabel(band: Pick<CatalogBand, 'rating_min' | 'rating_max'>): string {
	return `${band.rating_min}–${band.rating_max}`;
}

/** Bidak yang mewakili tingkat band; nama dan ikonnya dipakai sebagai nama level di UI. */
export type BandPiece = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

/**
 * Tingkat per batas bawah rating, urut naik menurut kekuatan bidak; tiap tingkat berlaku sampai
 * tingkat berikutnya.
 */
const TIERS: readonly { from: number; piece: BandPiece; name: string }[] = [
	{ from: 0, piece: 'pawn', name: 'Pion' },
	{ from: 800, piece: 'knight', name: 'Kuda' },
	{ from: 1200, piece: 'bishop', name: 'Gajah' },
	{ from: 1600, piece: 'rook', name: 'Benteng' },
	{ from: 2000, piece: 'queen', name: 'Menteri' },
	{ from: 2400, piece: 'king', name: 'Raja' }
];

function tierOf(band: number) {
	let found = TIERS[0];
	for (const tier of TIERS) if (band >= tier.from) found = tier;
	return found;
}

/** Nama tingkat band dari batas bawah ratingnya, mis. `Gajah` untuk 1200. */
export function bandTier(band: number): string {
	return tierOf(band).name;
}

/** Bidak tingkat band, untuk ikon level; mis. `bishop` untuk 1200. */
export function bandPiece(band: number): BandPiece {
	return tierOf(band).piece;
}

/** Nama pendek band dari batas bawahnya saja, mis. `Gajah 1200`; untuk eyebrow sesi. */
export function bandShortName(band: number): string {
	return `${bandTier(band)} ${band}`;
}

/** Nama lengkap band, mis. `Gajah · 1200–1399`. */
export function bandName(band: Pick<CatalogBand, 'band' | 'rating_min' | 'rating_max'>): string {
	return `${bandTier(band.band)} · ${bandLabel(band)}`;
}

export interface BandSummary extends CatalogBand {
	/** Jumlah koleksi yang punya sesi di band ini. */
	collections: number;
}

/** Band di katalog beserta jumlah koleksinya, dalam urutan katalog. */
export function bandSummaries(
	catalog: Pick<BandCatalogFile, 'bands' | 'collections'>
): BandSummary[] {
	const counts = new Map<number, number>();
	for (const collection of catalog.collections) {
		for (const item of collection.bands) counts.set(item.band, (counts.get(item.band) ?? 0) + 1);
	}
	return catalog.bands.map((band) => ({ ...band, collections: counts.get(band.band) ?? 0 }));
}

/** Ukuran unduhan dengan satuan desimal, mis. `63 KB` atau `0,7 MB`. */
export function formatBytes(bytes: number): string {
	if (bytes < 100_000) return `${Math.max(1, Math.round(bytes / 1000)).toLocaleString('id-ID')} KB`;
	const mb = bytes / 1_000_000;
	return `${mb.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}
