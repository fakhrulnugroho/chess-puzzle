// Membentuk `static/data/` dari dump puzzle Lichess: katalog, sesi latihan, dan pool Puzzle Rush
// dalam bentuk yang siap diambil browser. Aturan seleksinya ada di `scripts/dataset.config.ts`.
//
//   yarn build-data [--dump <berkas .csv.zst atau .csv>] [--out <folder>] [--verbose]
//
// Dump bawaannya `datasets/lichess_db_puzzle.csv.zst` (atau env LICHESS_PUZZLE_DUMP); sidik jarinya
// harus sama dengan `lichess.sha256` di konfigurasi. Isi folder keluaran dihapus lalu ditulis
// ulang. Hasilnya di-commit; masukan yang sama menghasilkan berkas yang sama, jadi build ulang
// tanpa perubahan tidak menghasilkan diff.

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRowParser, RowError } from '../src/lib/build/row.ts';
import { createBuilder } from '../src/lib/build/pipeline.ts';
import { readLineBatches, verifySha256 } from '../src/lib/build/dump.ts';
import { formatReport } from '../src/lib/build/report.ts';
import { CATALOG_PATH, collectionPath } from '../src/lib/puzzle/dataset.ts';
import { RUSH_POOL_PATH } from '../src/lib/rush/pool.ts';
import { config } from './dataset.config.ts';

const root = resolve(import.meta.dirname, '..');
const { values } = parseArgs({
	options: {
		dump: { type: 'string' },
		out: { type: 'string' },
		verbose: { type: 'boolean', default: false }
	}
});
const dump = resolve(
	values.dump ?? process.env.LICHESS_PUZZLE_DUMP ?? join(root, 'datasets/lichess_db_puzzle.csv.zst')
);
const outDir = resolve(values.out ?? join(root, 'static/data'));

if (!existsSync(dump)) {
	throw new Error(
		`dump tidak ditemukan: ${dump}\nUnduh lichess_db_puzzle.csv.zst dari https://database.lichess.org/#puzzles ` +
			'dan taruh di datasets/, atau tunjuk dengan --dump atau env LICHESS_PUZZLE_DUMP.'
	);
}
// Folder keluaran dikosongkan, jadi hanya folder kosong atau hasil build sebelumnya yang boleh.
if (
	existsSync(outDir) &&
	readdirSync(outDir).length > 0 &&
	!existsSync(join(outDir, CATALOG_PATH))
) {
	throw new Error(`${outDir} tidak kosong dan bukan hasil build-data; tidak ditimpa`);
}

const builder = createBuilder(config);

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
			builder.add(parse(line));
		} catch (error) {
			if (!(error instanceof RowError)) throw error;
			builder.reject({ id: error.id, reason: error.message });
		}
	}
}
if (!parse) throw new Error(`${dump} kosong`);

const result = builder.finish();

function write(path: string, value: unknown) {
	const target = join(outDir, decodeURIComponent(path));
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, `${JSON.stringify(value)}\n`);
}

rmSync(outDir, { recursive: true, force: true });
write(CATALOG_PATH, result.dataset.catalog);
for (const file of result.dataset.collections)
	write(collectionPath(file.provider, file.collection), file);
write(RUSH_POOL_PATH, result.rush);

console.log(['', ...formatReport(result, values.verbose), ''].join('\n'));
const puzzles = result.dataset.catalog.collections.reduce((sum, c) => sum + c.total, 0);
const rushPuzzles = result.rush.buckets.reduce((sum, bucket) => sum + bucket.puzzles.length, 0);
console.log(
	`${outDir}: ${result.dataset.collections.length} koleksi, ${puzzles} puzzle, ` +
		`${rushPuzzles} puzzle rush, dari ${dump}`
);
