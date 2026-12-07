// Band rating yang dipilih pengguna untuk latihan sesi. Disimpan di localStorage perangkat; halaman
// Puzzle dan detail koleksi menampilkan sesi band ini.

import type { CatalogBand } from './band-dataset.ts';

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
