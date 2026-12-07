// Band rating yang dipilih pengguna untuk latihan sesi, beserta label dan ringkasan band untuk
// ditampilkan. Pilihan disimpan di localStorage perangkat; halaman Puzzle dan detail koleksi
// menampilkan sesi band ini.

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

/** Nama tingkat per batas bawah rating, urut naik; tiap tingkat berlaku sampai tingkat berikutnya. */
const TIERS: readonly { from: number; name: string }[] = [
	{ from: 0, name: 'Pemula' },
	{ from: 800, name: 'Dasar' },
	{ from: 1200, name: 'Menengah' },
	{ from: 1600, name: 'Mahir' },
	{ from: 2000, name: 'Lanjut' },
	{ from: 2400, name: 'Master' }
];

/** Nama tingkat band dari batas bawah ratingnya, mis. `Menengah` untuk 1200. */
export function bandTier(band: number): string {
	let name = TIERS[0].name;
	for (const tier of TIERS) if (band >= tier.from) name = tier.name;
	return name;
}

/** Nama lengkap band, mis. `Menengah · 1200–1399`. */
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
