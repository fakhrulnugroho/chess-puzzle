import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readLineBatches, sha256, verifySha256 } from './dump.ts';

const TEXT = 'Id,Nama\n1,Zoë\n2,Ångström\r\n3,tanpa-akhir';
const bytes = Buffer.from(TEXT, 'utf8');

/** Frame lompat 4 byte berisi ukuran frame berikutnya, lalu frame itu, seperti keluaran pzstd. */
function pzstd(parts: Buffer[]): Buffer {
	return Buffer.concat(
		parts.flatMap((part) => {
			const frame = zstdCompressSync(part);
			const header = Buffer.alloc(12);
			header.writeUInt32LE(0x184d2a50, 0);
			header.writeUInt32LE(4, 4);
			header.writeUInt32LE(frame.length, 8);
			return [header, frame];
		})
	);
}

async function lines(path: string): Promise<string[]> {
	const out: string[] = [];
	for await (const batch of readLineBatches(path)) out.push(...batch);
	return out;
}

let dir: string;
beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), 'build-dump-'));
});
afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe('readLineBatches', () => {
	it('menyambung baris dan karakter UTF-8 yang terbelah di batas frame', async () => {
		// Potongan pertama jatuh di tengah "ë" (dua byte), potongan kedua di tengah baris berikutnya.
		const cut = bytes.indexOf(Buffer.from('ë')) + 1;
		const path = join(dir, 'terbelah.csv.zst');
		writeFileSync(
			path,
			pzstd([bytes.subarray(0, cut), bytes.subarray(cut, cut + 6), bytes.subarray(cut + 6)])
		);

		expect(await lines(path)).toEqual(['Id,Nama', '1,Zoë', '2,Ångström', '3,tanpa-akhir']);
	});

	it('membaca berkas zstd biasa tanpa frame lompat', async () => {
		const path = join(dir, 'biasa.csv.zst');
		writeFileSync(path, zstdCompressSync(bytes));

		expect(await lines(path)).toEqual(['Id,Nama', '1,Zoë', '2,Ångström', '3,tanpa-akhir']);
	});

	it('membaca csv tanpa kompresi', async () => {
		const path = join(dir, 'polos.csv');
		writeFileSync(path, bytes);

		expect(await lines(path)).toEqual(['Id,Nama', '1,Zoë', '2,Ångström', '3,tanpa-akhir']);
	});

	it('menolak berkas .zst yang bukan zstd', async () => {
		const path = join(dir, 'palsu.csv.zst');
		writeFileSync(path, 'bukan zstd sama sekali');

		await expect(lines(path)).rejects.toThrow('bukan berkas zstd');
	});

	it('menolak berkas yang terpotong di tengah frame', async () => {
		const path = join(dir, 'terpotong.csv.zst');
		const full = pzstd([bytes]);
		writeFileSync(path, full.subarray(0, full.length - 5));

		await expect(lines(path)).rejects.toThrow('terpotong');
	});
});

describe('verifySha256', () => {
	it('lolos untuk sidik jari yang sama dan menolak yang lain', async () => {
		const path = join(dir, 'sidik.csv');
		writeFileSync(path, 'isi');
		const digest = await sha256(path);

		expect(digest).toHaveLength(64);
		await expect(verifySha256(path, digest)).resolves.toBeUndefined();
		await expect(verifySha256(path, '0'.repeat(64))).rejects.toThrow('sha256');
	});
});
