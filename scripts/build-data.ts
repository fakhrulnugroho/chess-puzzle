// Membentuk `static/data/` dari dump puzzle Lichess: katalog, satu berkas sesi latihan per band
// rating, dan pool Puzzle Rush, dalam bentuk yang siap diambil browser. Aturan seleksinya ada di
// `scripts/dataset.config.ts`.
//
//   yarn build-data [--dump <berkas .csv.zst atau .csv>] [--out <folder>] [--verbose] [--report-only]
//
// `--report-only` hanya mencetak stok puzzle per koleksi dan band rating untuk menentukan jatah per
// band; tidak ada berkas yang ditulis atau dihapus.
//
// Dump bawaannya `datasets/lichess_db_puzzle.csv.zst` (atau env LICHESS_PUZZLE_DUMP); sidik jarinya
// harus sama dengan `lichess.sha256` di konfigurasi. Isi folder keluaran dihapus lalu ditulis
// ulang. Hasilnya di-commit; masukan yang sama menghasilkan berkas yang sama, jadi build ulang
// tanpa perubahan tidak menghasilkan diff.

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRowParser, RowError } from '../src/lib/build/row.ts';
import { createBuilder, createStockBuilder, type StockBuilder } from '../src/lib/build/pipeline.ts';
import { readLineBatches, verifySha256 } from '../src/lib/build/dump.ts';
import { formatReport, formatStockReport } from '../src/lib/build/report.ts';
import { BAND_CATALOG_PATH, serialize } from '../src/lib/puzzle/band-dataset.ts';
import { RUSH_POOL_PATH } from '../src/lib/rush/pool.ts';
import { config } from './dataset.config.ts';

const root = resolve(import.meta.dirname, '..');
const { values } = parseArgs({
	options: {
		dump: { type: 'string' },
		out: { type: 'string' },
		verbose: { type: 'boolean', default: false },
		'report-only': { type: 'boolean', default: false }
	}
});
const dump = resolve(
	values.dump ?? process.env.LICHESS_PUZZLE_DUMP ?? join(root, 'datasets/lichess_db_puzzle.csv.zst')
);
const outDir = resolve(values.out ?? join(root, 'static/data'));
const reportOnly = values['report-only'];

if (!existsSync(dump)) {
	throw new Error(
		`dump tidak ditemukan: ${dump}\nUnduh lichess_db_puzzle.csv.zst dari https://database.lichess.org/#puzzles ` +
			'dan taruh di datasets/, atau tunjuk dengan --dump atau env LICHESS_PUZZLE_DUMP.'
	);
}
// Folder keluaran dikosongkan, jadi hanya folder kosong atau hasil build sebelumnya yang boleh.
if (
	!reportOnly &&
	existsSync(outDir) &&
	readdirSync(outDir).length > 0 &&
	!existsSync(join(outDir, BAND_CATALOG_PATH))
) {
	throw new Error(`${outDir} tidak kosong dan bukan hasil build-data; tidak ditimpa`);
}

/** Memeriksa sidik jari dump lalu meneruskan setiap barisnya ke `sink`. */
async function readDump(sink: Pick<StockBuilder, 'add' | 'reject'>) {
	console.log(`memeriksa sidik jari ${dump}`);
	await verifySha256(dump, config.lichess.sha256);

	console.log('membaca dump');
	let parse: ReturnType<typeof createRowParser> | undefined;
	for await (const batch of readLineBatches(dump)) {
		for (const line of batch) {
			if (line === '') continue;
			if (!parse) {
				parse = createRowParser(line);
				continue;
			}
			try {
				sink.add(parse(line));
			} catch (error) {
				if (!(error instanceof RowError)) throw error;
				sink.reject({ id: error.id, reason: error.message });
			}
		}
	}
	if (!parse) throw new Error(`${dump} kosong`);
}

// Builder dibuat sebelum dump dibaca, supaya konfigurasi yang salah gagal lebih dulu.
if (reportOnly) {
	const stockBuilder = createStockBuilder(config);
	await readDump(stockBuilder);
	console.log(['', ...formatStockReport(stockBuilder.finish(), values.verbose), ''].join('\n'));
	console.log(`stok dari ${dump}; tidak ada berkas yang ditulis`);
	process.exit(0);
}

const builder = createBuilder(config);
await readDump(builder);
const result = builder.finish();

/** Menulis `text` apa adanya, supaya ukuran dan hash di katalog cocok dengan isi berkas. */
function write(path: string, text: string) {
	const target = join(outDir, path);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, text);
}

rmSync(outDir, { recursive: true, force: true });
write(BAND_CATALOG_PATH, serialize(result.dataset.catalog));
for (const file of result.dataset.files) write(file.path, file.text);
write(RUSH_POOL_PATH, serialize(result.rush));

console.log(['', ...formatReport(result, values.verbose), ''].join('\n'));
const { catalog } = result.dataset;
const puzzles = catalog.bands.reduce((sum, band) => sum + band.total, 0);
const bytes = catalog.bands.reduce((sum, band) => sum + band.bytes, 0);
const rushPuzzles = result.rush.buckets.reduce((sum, bucket) => sum + bucket.puzzles.length, 0);
console.log(
	`${outDir}: ${catalog.collections.length} koleksi, ${catalog.bands.length} band, ` +
		`${puzzles} puzzle (${(bytes / 1024 / 1024).toFixed(1)} MB), ${rushPuzzles} puzzle rush, ` +
		`dari ${dump}`
);
