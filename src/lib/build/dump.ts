// Membaca dump puzzle Lichess dari disk: memeriksa sidik jarinya, membuka `.csv.zst` atau `.csv`,
// dan menyerahkan barisnya per kelompok. Hanya dipakai skrip build, tidak ikut ke aplikasi.

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { createZstdDecompress, zstdDecompressSync } from 'node:zlib';

const ZSTD_MAGIC = 0xfd2fb528;
const SKIPPABLE_MAGIC = 0x184d2a50;
const SKIPPABLE_MASK = 0xfffffff0;
const FRAME_HEADER = 12;

/** sha256 heksadesimal sebuah berkas, dibaca streaming. */
export async function sha256(path: string): Promise<string> {
	const hash = createHash('sha256');
	for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
	return hash.digest('hex');
}

/** Galat bila berkas bukan dump yang dipin konfigurasi, supaya data tidak dibangun dari berkas lain. */
export async function verifySha256(path: string, expected: string): Promise<void> {
	const actual = await sha256(path);
	if (actual !== expected) {
		throw new Error(`${path}: sha256 ${actual}, konfigurasi meminta ${expected}`);
	}
}

async function readAt(file: FileHandle, length: number, position: number): Promise<Buffer> {
	const buffer = Buffer.alloc(length);
	const { bytesRead } = await file.read(buffer, 0, length, position);
	if (bytesRead !== length) throw new Error(`berkas terpotong di byte ${position}`);
	return buffer;
}

/**
 * Isi dump zstd, satu bagian per frame. Dump Lichess dibuat dengan pzstd: tiap frame didahului
 * frame lompat (skippable) 4 byte berisi ukuran frame berikutnya. Aliran zstd bawaan Node berhenti
 * di frame lompat pertama, jadi frame dipisah di sini dan didekompres satu per satu. Berkas
 * zstd biasa, tanpa frame lompat, dibaca lewat aliran.
 */
async function* zstdParts(path: string): AsyncGenerator<Buffer> {
	const file = await open(path, 'r');
	try {
		const magic = (await readAt(file, 4, 0)).readUInt32LE(0);
		if (magic === ZSTD_MAGIC) {
			yield* createReadStream(path).pipe(createZstdDecompress()) as AsyncIterable<Buffer>;
			return;
		}
		if ((magic & SKIPPABLE_MASK) >>> 0 !== SKIPPABLE_MAGIC) {
			throw new Error(`${path}: bukan berkas zstd`);
		}
		const { size } = await file.stat();
		for (let position = 0; position < size;) {
			const header = await readAt(file, FRAME_HEADER, position);
			if ((header.readUInt32LE(0) & SKIPPABLE_MASK) >>> 0 !== SKIPPABLE_MAGIC) {
				throw new Error(`${path}: byte ${position} bukan frame lompat`);
			}
			if (header.readUInt32LE(4) !== 4) {
				throw new Error(`${path}: frame lompat di byte ${position} bukan berisi ukuran frame`);
			}
			const length = header.readUInt32LE(8);
			const frame = await readAt(file, length, position + FRAME_HEADER);
			yield zstdDecompressSync(frame);
			position += FRAME_HEADER + length;
		}
	} finally {
		await file.close();
	}
}

/**
 * Baris sebuah dump `.csv.zst` atau `.csv`, per kelompok: satu kelompok per bagian terdekompresi.
 * Baris yang terbelah di batas bagian disambung lagi, juga karakter UTF-8 yang terbelah. Akhir
 * baris `\r\n` dikenali.
 */
export async function* readLineBatches(path: string): AsyncGenerator<string[]> {
	const parts = path.toLowerCase().endsWith('.zst')
		? zstdParts(path)
		: (createReadStream(path) as AsyncIterable<Buffer>);
	const decoder = new TextDecoder();
	let rest = '';
	for await (const part of parts) {
		const lines = (rest + decoder.decode(part, { stream: true })).split('\n');
		rest = lines.pop() ?? '';
		yield lines.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
	}
	rest += decoder.decode();
	if (rest !== '') yield [rest];
}
