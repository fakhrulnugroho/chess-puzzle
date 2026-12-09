import { describe, expect, it } from 'vitest';
import {
	analyzeGame,
	ANALYSIS_NODES,
	AnalysisAbortedError,
	EngineError,
	type EngineWorker
} from './analyzer.ts';

/** Lines the fake engine prints for the n-th search (from 0), given the position command. */
type Script = (position: string, search: number) => string[];

class FakeEngine implements EngineWorker {
	sent: string[] = [];
	terminated = false;
	onmessage: EngineWorker['onmessage'] = null;
	onerror: EngineWorker['onerror'] = null;
	#searches = 0;
	#position = '';

	constructor(
		private script: Script = () => [],
		private silent = false
	) {}

	postMessage(message: string) {
		this.sent.push(message);
		if (this.silent) return;
		if (message.startsWith('position')) this.#position = message;
		let lines: string[] = [];
		if (message === 'uci') lines = ['id name Stockfish 19', 'uciok'];
		else if (message === 'isready') lines = ['readyok'];
		else if (message.startsWith('go nodes')) lines = this.script(this.#position, this.#searches++);
		// Dibalas asinkron, seperti worker sungguhan.
		setTimeout(() => {
			for (const line of lines) this.onmessage?.({ data: line });
		}, 0);
	}

	terminate() {
		this.terminated = true;
	}
}

/** Skor tiap posisi dari sudut pihak yang giliran, dalam urutan pencarian. */
function scores(...values: string[]): Script {
	return (_position, search) => [
		'info depth 1 score cp 0 pv e2e4',
		`info depth 12 score ${values[search]} nodes 1000 pv e2e4 e7e5`,
		'bestmove e2e4 ponder e7e5'
	];
}

describe('analyzeGame', () => {
	it('mengirim perintah UCI berurutan dengan batas node tetap', async () => {
		const worker = new FakeEngine(scores('cp 20', 'cp 30', 'cp 10'));
		await analyzeGame(() => worker, ['e2e4', 'e7e5']);
		expect(worker.sent).toEqual([
			'uci',
			'setoption name Hash value 16',
			'isready',
			'ucinewgame',
			'isready',
			'position startpos',
			`go nodes ${ANALYSIS_NODES}`,
			'ucinewgame',
			'isready',
			'position startpos moves e2e4',
			`go nodes ${ANALYSIS_NODES}`,
			'ucinewgame',
			'isready',
			'position startpos moves e2e4 e7e5',
			`go nodes ${ANALYSIS_NODES}`
		]);
	});

	it('mengembalikan skor dari sudut putih beserta langkah terbaik, dan menghentikan worker', async () => {
		const worker = new FakeEngine(scores('cp 20', 'cp 30', 'mate 2'));
		const result = await analyzeGame(() => worker, ['e2e4', 'e7e5']);
		// Sesudah ply ganjil giliran hitam, jadi skornya dibalik.
		expect(result.evals).toEqual([{ cp: 20 }, { cp: -30 }, { mate: 2 }]);
		expect(result.best).toEqual(['e2e4', 'e2e4', 'e2e4']);
		expect(worker.terminated).toBe(true);
	});

	it('memakai skor terakhir sebelum bestmove, termasuk skor batas', async () => {
		const worker = new FakeEngine(() => [
			'info depth 10 score cp 40 pv e2e4',
			'info depth 11 score cp 55 upperbound',
			'bestmove d2d4'
		]);
		const result = await analyzeGame(() => worker, []);
		expect(result.evals).toEqual([{ cp: 55 }]);
		expect(result.best).toEqual(['d2d4']);
	});

	it('posisi akhir skakmat tidak dicari engine', async () => {
		const worker = new FakeEngine(scores('cp 20', 'cp -10', 'cp 30', 'cp -5'));
		const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
		const result = await analyzeGame(() => worker, moves);
		expect(result.evals).toHaveLength(5);
		expect(result.evals[4]).toEqual({ mate: 0 });
		expect(result.best[4]).toBe('');
		expect(worker.sent.filter((message) => message.startsWith('go '))).toHaveLength(4);
	});

	it('melaporkan kemajuan tiap posisi', async () => {
		const worker = new FakeEngine(scores('cp 0', 'cp 0', 'cp 0'));
		const progress: [number, number][] = [];
		await analyzeGame(() => worker, ['e2e4', 'e7e5'], {
			onProgress: (done, total) => progress.push([done, total])
		});
		expect(progress).toEqual([
			[1, 3],
			[2, 3],
			[3, 3]
		]);
	});

	it('gagal bila engine tidak memberi skor', async () => {
		const worker = new FakeEngine(() => ['bestmove e2e4']);
		await expect(analyzeGame(() => worker, [])).rejects.toThrow('Engine tidak memberi skor.');
		expect(worker.terminated).toBe(true);
	});

	it('dibatalkan di tengah jalan', async () => {
		const controller = new AbortController();
		const worker = new FakeEngine(scores('cp 0', 'cp 0', 'cp 0'));
		const run = analyzeGame(() => worker, ['e2e4', 'e7e5'], {
			signal: controller.signal,
			onProgress: (done) => {
				if (done === 1) controller.abort();
			}
		});
		await expect(run).rejects.toBeInstanceOf(AnalysisAbortedError);
		expect(worker.terminated).toBe(true);
	});

	it('sudah dibatalkan sebelum mulai: worker tidak dibuat', async () => {
		const controller = new AbortController();
		controller.abort();
		let created = false;
		const run = analyzeGame(
			() => {
				created = true;
				return new FakeEngine();
			},
			[],
			{ signal: controller.signal }
		);
		await expect(run).rejects.toBeInstanceOf(AnalysisAbortedError);
		expect(created).toBe(false);
	});

	it('galat worker', async () => {
		const worker = new FakeEngine(undefined, true);
		const run = analyzeGame(() => worker, []);
		setTimeout(() => worker.onerror?.({ message: 'wasm gagal dimuat' }), 0);
		await expect(run).rejects.toThrow('wasm gagal dimuat');
		expect(worker.terminated).toBe(true);
	});

	it('engine yang tidak menjawab melewati batas waktu', async () => {
		const worker = new FakeEngine(undefined, true);
		const run = analyzeGame(() => worker, [], { timeouts: { ready: 20 } });
		await expect(run).rejects.toBeInstanceOf(EngineError);
		await expect(run).rejects.toThrow('Engine tidak merespons.');
		expect(worker.terminated).toBe(true);
	});

	it('langkah yang tidak sah ditolak sebelum engine dimuat', async () => {
		let created = false;
		const run = analyzeGame(() => {
			created = true;
			return new FakeEngine();
		}, ['e2e5']);
		await expect(run).rejects.toThrow();
		expect(created).toBe(false);
	});
});
