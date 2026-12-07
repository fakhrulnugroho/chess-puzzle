import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	// `function` biasa, bukan arrow: dipanggil dengan `new`.
	MaiaClient: vi.fn(function () {
		return { load: vi.fn(() => Promise.resolve()), terminate: vi.fn() };
	}),
	isModelCached: vi.fn<() => Promise<boolean>>()
}));

vi.mock('./client.ts', () => mocks);

import { MaiaModel } from './model.svelte.ts';

describe('MaiaModel', () => {
	beforeEach(() => {
		mocks.MaiaClient.mockClear();
		mocks.isModelCached.mockReset();
	});

	it('AC-2: terminate saat prepare menunggu isModelCached tidak membuat MaiaClient', async () => {
		let resolveCached: (cached: boolean) => void = () => {};
		mocks.isModelCached.mockReturnValue(
			new Promise<boolean>((resolve) => {
				resolveCached = resolve;
			})
		);
		const model = new MaiaModel();

		const prepared = model.prepare();
		model.terminate();
		resolveCached(true);
		await prepared;

		expect(mocks.MaiaClient).not.toHaveBeenCalled();
	});

	it('AC-2: load sesudah terminate tidak membuat MaiaClient', async () => {
		const model = new MaiaModel();

		model.terminate();
		await model.load();

		expect(mocks.MaiaClient).not.toHaveBeenCalled();
	});
});
