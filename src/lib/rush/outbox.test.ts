import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecordRushRunRequest, RushRun } from '#lib/api/puzzle-rush.ts';
import {
	PendingRuns,
	RUSH_PENDING_KEY,
	RushRunSender,
	parsePending,
	type KeyValueStorage,
	type RushSenderOptions
} from './outbox';
import { RushRunConflictError } from './local';

function request(id: string): RecordRushRunRequest {
	return {
		client_run_id: id,
		mode: 'blitz_3m',
		seed: 1,
		started_at: '2026-12-05T09:00:00.000Z',
		ended_at: '2026-12-05T09:03:00.000Z',
		puzzles: [{ position: 1, puzzle_id: 'lichess:a', solved: true, duration_ms: 1000 }]
	};
}

function savedRun(body: RecordRushRunRequest): RushRun {
	return {
		id: 1,
		client_run_id: body.client_run_id,
		mode: body.mode,
		seed: body.seed,
		score: 1,
		strikes: 0,
		duration_ms: 180000,
		started_at: body.started_at,
		ended_at: body.ended_at,
		puzzles: []
	};
}

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => void data.set(key, value),
		removeItem: (key) => void data.delete(key)
	};
}

/** Penyimpanan ke-n gagal dengan `errors[n]` bila ada; selebihnya diterima. */
function setup(errors: Error[] = [], extra: Partial<RushSenderOptions> = {}) {
	const storage = memoryStorage();
	const send = vi.fn<RushSenderOptions['send']>((body) => {
		const error = errors.shift();
		return error === undefined ? Promise.resolve(savedRun(body)) : Promise.reject(error);
	});
	const onSaved = vi.fn();
	const onRejected = vi.fn();
	const sender = new RushRunSender({
		send,
		storage,
		onSaved,
		onRejected,
		retryDelays: [100, 200],
		...extra
	});
	const stored = () => parsePending(storage.data.get(RUSH_PENDING_KEY) ?? null);
	return { storage, send, sender, onSaved, onRejected, stored };
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('RushRunSender', () => {
	it('menaruh payload di antrean sebelum disimpan, lalu menghapusnya sesudah tersimpan', async () => {
		const { sender, send, stored, onSaved } = setup();
		sender.enqueue(request('a'));
		expect(stored().map((r) => r.client_run_id)).toEqual(['a']);
		await vi.runAllTimersAsync();
		expect(send).toHaveBeenCalledTimes(1);
		expect(stored()).toEqual([]);
		expect(onSaved).toHaveBeenCalledWith(request('a'), expect.objectContaining({ id: 1 }));
	});

	it('menyimpan ulang payload yang sama sesudah IndexedDB gagal', async () => {
		const { sender, send, stored } = setup([
			new DOMException('quota', 'QuotaExceededError'),
			new Error('db tertutup')
		]);
		sender.enqueue(request('a'));
		await vi.advanceTimersByTimeAsync(0);
		expect(sender.state).toEqual({ pending: 1, retrying: true });
		await vi.advanceTimersByTimeAsync(100);
		expect(send).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(200);
		expect(send).toHaveBeenCalledTimes(3);
		expect(send.mock.calls.map(([body]) => body)).toEqual([
			request('a'),
			request('a'),
			request('a')
		]);
		expect(stored()).toEqual([]);
		expect(sender.state).toEqual({ pending: 0, retrying: false });
	});

	it('membuang payload yang ditolak dan lanjut ke berikutnya', async () => {
		const { storage, sender, send, stored, onRejected, onSaved } = setup([
			new RushRunConflictError('a')
		]);
		new PendingRuns(storage).add(request('a'));
		sender.enqueue(request('b'));
		await vi.runAllTimersAsync();
		expect(send).toHaveBeenCalledTimes(2);
		expect(onRejected).toHaveBeenCalledWith(request('a'), expect.any(RushRunConflictError));
		expect(onSaved).toHaveBeenCalledWith(request('b'), expect.anything());
		expect(stored()).toEqual([]);
	});

	it('flush menyimpan sisa payload dari kunjungan sebelumnya', async () => {
		const { storage, sender, send, stored } = setup();
		new PendingRuns(storage).add(request('a'));
		await sender.flush();
		expect(send).toHaveBeenCalledWith(request('a'));
		expect(stored()).toEqual([]);
	});
});

describe('PendingRuns', () => {
	it('mengganti payload dengan client_run_id yang sama', () => {
		const pending = new PendingRuns(memoryStorage());
		pending.add(request('a'));
		pending.add({ ...request('a'), seed: 9 });
		expect(pending.list()).toEqual([{ ...request('a'), seed: 9 }]);
	});

	it('tetap bekerja di memori bila storage menolak', () => {
		const broken: KeyValueStorage = {
			getItem: () => {
				throw new Error('denied');
			},
			setItem: () => {
				throw new Error('denied');
			},
			removeItem: () => {}
		};
		const pending = new PendingRuns(broken);
		pending.add(request('a'));
		expect(pending.list().map((r) => r.client_run_id)).toEqual(['a']);
	});
});

describe('parsePending', () => {
	it('JSON rusak dianggap kosong dan entri tidak sah dibuang', () => {
		expect(parsePending('{oops')).toEqual([]);
		expect(parsePending('{}')).toEqual([]);
		expect(parsePending(JSON.stringify([request('a'), { client_run_id: 'b' }]))).toEqual([
			request('a')
		]);
	});
});
