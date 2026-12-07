import { describe, expect, it } from 'vitest';
import {
	groupSessionCatalog,
	type PracticeSessionCatalog,
	type PracticeSessionCollection,
	type PracticeSessionInfo
} from '#lib/api/puzzle.ts';
import {
	blockIndexOf,
	collectionProgress,
	filterSessionCatalog,
	formatCollectionRef,
	hasSessionHistory,
	locateCollection,
	parseCollectionRef,
	sessionBlocks,
	typicalSessionSize
} from './catalog.ts';

function session(number: number, extra: Partial<PracticeSessionInfo> = {}): PracticeSessionInfo {
	return { number, count: 10, completed_runs: 0, active: false, ...extra };
}

function collection(
	slug: string,
	name: string,
	group: string,
	sessions: PracticeSessionInfo[] = [session(1)],
	provider = 'lichess'
): PracticeSessionCollection {
	return {
		provider,
		collection: slug,
		name,
		group,
		total: sessions.reduce((sum, s) => sum + s.count, 0),
		active: sessions.some((s) => s.active),
		sessions
	};
}

const CATALOG: PracticeSessionCatalog = {
	providers: [
		{
			slug: 'lichess',
			name: 'Lichess',
			url: 'https://lichess.org',
			license: 'CC0-1.0',
			groups: [
				{ slug: 'opening', name: 'Pembukaan' },
				{ slug: 'endgame', name: 'Endgame', children: [{ slug: 'rook', name: 'Benteng' }] }
			]
		}
	],
	active_run: null,
	collections: [
		collection('sicilian', 'Sicilian Defense', 'opening'),
		collection('grunfeld', 'Grünfeld Defense', 'opening', [session(1), session(2)]),
		collection('rook-endgame', 'Rook Endgame', 'endgame.rook', [session(1, { active: true })]),
		collection('pawn-endgame', 'Pawn Endgame', 'endgame')
	]
};

describe('formatCollectionRef / parseCollectionRef', () => {
	it('bolak-balik, termasuk slug dengan karakter khusus', () => {
		const ref = { provider: 'other-source', collection: 'a/b c' };
		expect(parseCollectionRef(formatCollectionRef(ref))).toEqual(ref);
		expect(formatCollectionRef({ provider: 'lichess', collection: 'alekhine' })).toBe(
			'lichess/alekhine'
		);
	});

	it.each([null, '', 'lichess', 'lichess/', 'a/b/c', 'lichess/%E0%A4%A'])('menolak %s', (value) => {
		expect(parseCollectionRef(value)).toBeNull();
	});
});

describe('collectionProgress', () => {
	it('menghitung sesi selesai dan memilih sesi pertama yang belum selesai', () => {
		const progress = collectionProgress({
			sessions: [session(1, { completed_runs: 2 }), session(2), session(3, { completed_runs: 1 })]
		});
		expect(progress).toEqual({ completed: 2, total: 3, ratio: 2 / 3, next: 2, nextActive: false });
	});

	it('mendahulukan sesi yang sedang berjalan', () => {
		const progress = collectionProgress({
			sessions: [session(1), session(2, { completed_runs: 1, active: true })]
		});
		expect(progress.next).toBe(2);
		expect(progress.nextActive).toBe(true);
	});

	it('next null bila semua selesai, rasio 0 bila kosong', () => {
		expect(collectionProgress({ sessions: [session(1, { completed_runs: 1 })] }).next).toBeNull();
		expect(collectionProgress({ sessions: [] })).toEqual({
			completed: 0,
			total: 0,
			ratio: 0,
			next: null,
			nextActive: false
		});
	});
});

describe('hasSessionHistory', () => {
	it('benar bila pernah selesai atau sedang berjalan', () => {
		expect(hasSessionHistory(session(1))).toBe(false);
		expect(hasSessionHistory(session(1, { completed_runs: 1 }))).toBe(true);
		expect(hasSessionHistory(session(1, { active: true }))).toBe(true);
	});
});

describe('typicalSessionSize', () => {
	it('mengambil jumlah yang paling sering', () => {
		expect(typicalSessionSize([session(1), session(2), session(3, { count: 11 })])).toBe(10);
	});

	it('null bila tidak ada sesi', () => {
		expect(typicalSessionSize([])).toBeNull();
	});
});

describe('sessionBlocks / blockIndexOf', () => {
	it('membagi per ukuran blok dengan blok terakhir terpotong', () => {
		expect(sessionBlocks(215)).toEqual([
			{ first: 1, last: 50 },
			{ first: 51, last: 100 },
			{ first: 101, last: 150 },
			{ first: 151, last: 200 },
			{ first: 201, last: 215 }
		]);
		expect(sessionBlocks(7)).toEqual([{ first: 1, last: 7 }]);
		expect(sessionBlocks(0)).toEqual([]);
	});

	it('menemukan blok sebuah sesi', () => {
		expect(blockIndexOf(1, 215)).toBe(0);
		expect(blockIndexOf(50, 215)).toBe(0);
		expect(blockIndexOf(51, 215)).toBe(1);
		expect(blockIndexOf(215, 215)).toBe(4);
		expect(blockIndexOf(999, 215)).toBe(0);
	});
});

describe('locateCollection', () => {
	it('memberi nama provider dan jalur nama grup', () => {
		const found = locateCollection(CATALOG, { provider: 'lichess', collection: 'rook-endgame' });
		expect(found?.collection.name).toBe('Rook Endgame');
		expect(found?.providerName).toBe('Lichess');
		expect(found?.groupNames).toEqual(['Endgame', 'Benteng']);
	});

	it('null bila koleksi tidak ada', () => {
		expect(locateCollection(CATALOG, { provider: 'lichess', collection: 'x' })).toBeNull();
	});

	it('memakai nama dari slug bila provider atau grup tidak dikenal', () => {
		const catalog: PracticeSessionCatalog = {
			providers: [],
			active_run: null,
			collections: [collection('c', 'C', 'mate-tactics', [session(1)], 'my-source')]
		};
		const found = locateCollection(catalog, { provider: 'my-source', collection: 'c' });
		expect(found?.providerName).toBe('My source');
		expect(found?.groupNames).toEqual(['Mate tactics']);
	});
});

describe('filterSessionCatalog', () => {
	const tree = groupSessionCatalog(CATALOG);

	it('query kosong mengembalikan pohon apa adanya', () => {
		expect(filterSessionCatalog(tree, '  ')).toBe(tree);
	});

	it('mencocokkan nama tanpa membedakan huruf besar dan diakritik', () => {
		const result = filterSessionCatalog(tree, 'GRUNF');
		expect(result).toHaveLength(1);
		expect(result[0].groups.map((g) => g.name)).toEqual(['Pembukaan']);
		expect(result[0].groups[0].collections.map((c) => c.collection)).toEqual(['grunfeld']);
		expect(result[0].groups[0].collectionCount).toBe(1);
		expect(result[0].groups[0].sessionCount).toBe(2);
	});

	it('menyertakan grup anak dan menghitung ulang status aktif', () => {
		const [provider] = filterSessionCatalog(tree, 'endgame');
		const [endgame] = provider.groups;
		expect(endgame.collections.map((c) => c.collection)).toEqual(['pawn-endgame']);
		expect(endgame.children.map((c) => c.name)).toEqual(['Benteng']);
		expect(endgame.collectionCount).toBe(2);
		expect(endgame.active).toBe(true);

		const [pawnOnly] = filterSessionCatalog(tree, 'pawn');
		expect(pawnOnly.groups[0].children).toEqual([]);
		expect(pawnOnly.groups[0].active).toBe(false);
	});

	it('kosong bila tidak ada yang cocok', () => {
		expect(filterSessionCatalog(tree, 'zzz')).toEqual([]);
	});
});
