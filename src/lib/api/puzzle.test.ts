import { describe, expect, it } from 'vitest';
import {
	ApiError,
	errorMessage,
	formatSessionRef,
	groupSessionCatalog,
	humanizeSlug,
	parseSessionRef,
	type PracticeSessionCatalog,
	type PracticeSessionCollection,
	type PracticeSessionProvider
} from './puzzle';

const SESSION_REF = { provider: 'other-source', collection: 'tactics-set', number: 12 };

describe('formatSessionRef / parseSessionRef', () => {
	it('bolak-balik tanpa kehilangan slug dan nomor', () => {
		expect(formatSessionRef(SESSION_REF)).toBe('other-source/tactics-set/12');
		expect(parseSessionRef(formatSessionRef(SESSION_REF))).toEqual(SESSION_REF);
	});

	it('AC-6: round-trip collection bergaris miring', () => {
		const ref = { provider: 'other-source', collection: 'a/b', number: 3 };
		expect(parseSessionRef(formatSessionRef(ref))).toEqual(ref);
	});

	it('AC-6: ref tanpa karakter khusus tetap berformat provider/collection/nomor', () => {
		expect(formatSessionRef({ provider: 'other-source', collection: 'tactics', number: 12 })).toBe(
			'other-source/tactics/12'
		);
	});

	it('AC-6: parseSessionRef mengembalikan null bila decode bagian gagal', () => {
		expect(parseSessionRef('other-source/%E0%A4%A/1')).toBeNull();
	});

	it.each([
		null,
		'',
		'a/b',
		'a/b/1/2',
		'a//1',
		'a/b/0',
		'a/b/-1',
		'a/b/1.5',
		'a/b/x',
		'a/b/01',
		'a/b/ 1'
	])('menolak %j', (value) => {
		expect(parseSessionRef(value)).toBeNull();
	});
});

describe('humanizeSlug', () => {
	it('mengganti tanda hubung dan membesarkan huruf pertama', () => {
		expect(humanizeSlug('mate-in-2')).toBe('Mate in 2');
	});
});

describe('errorMessage', () => {
	it('memetakan pesan dari status, bukan dari pesan server', () => {
		expect(errorMessage(new ApiError(404, 'set not found'), 'Set tidak ditemukan.')).toBe(
			'Set tidak ditemukan.'
		);
		expect(errorMessage(new ApiError(500, 'internal error'))).toMatch(/Server sedang bermasalah/);
		expect(errorMessage(new ApiError(0, 'x'))).toMatch(/Tidak bisa terhubung/);
		expect(errorMessage(new ApiError(400, 'limit'))).toBe('Permintaan tidak bisa diproses.');
	});

	it('memetakan galat data di perangkat', () => {
		const missing = new Error('x');
		missing.name = 'DataNotFoundError';
		expect(errorMessage(missing, 'Sesi tidak ada.')).toBe('Sesi tidak ada.');
		expect(errorMessage(new TypeError('Failed to fetch'))).toMatch(/belum tersimpan di perangkat/);
		expect(errorMessage(new Error('QuotaExceededError'))).toMatch(/Data di perangkat/);
	});
});

describe('groupSessionCatalog', () => {
	const PROVIDERS: PracticeSessionProvider[] = [
		{
			slug: 'lichess',
			name: 'Lichess',
			url: 'https://lichess.org',
			license: 'CC0-1.0',
			groups: [
				{ slug: 'opening', name: 'Pembukaan' },
				{
					slug: 'endgame',
					name: 'Endgame',
					children: [{ slug: 'rook', name: 'Benteng' }]
				},
				{ slug: 'middlegame', name: 'Middlegame' }
			]
		},
		{
			slug: 'other-source',
			name: 'Sumber Lain',
			url: 'https://example.org/sumber',
			license: 'MIT',
			groups: [{ slug: 'tactics', name: 'Taktik' }]
		}
	];

	function collection(
		provider: string,
		slug: string,
		group: string,
		sessions = 2,
		activeSession?: number
	): PracticeSessionCollection {
		return {
			provider,
			collection: slug,
			name: humanizeSlug(slug),
			group,
			total: sessions * 50,
			active: activeSession !== undefined,
			sessions: Array.from({ length: sessions }, (_, i) => ({
				number: i + 1,
				count: 50,
				completed_runs: 0,
				active: i + 1 === activeSession
			}))
		};
	}

	it('mengelompokkan per provider dan grup dengan urutan dari katalog', () => {
		const tree = groupSessionCatalog({
			providers: PROVIDERS,
			active_run: null,
			collections: [
				collection('other-source', 'uwe', 'tactics'),
				collection('lichess', 'queen-endgame', 'endgame'),
				collection('lichess', 'sicilian', 'opening', 3),
				collection('lichess', 'rook-endgame', 'endgame.rook', 4)
			]
		});

		expect(tree.map((p) => p.name)).toEqual(['Lichess', 'Sumber Lain']);
		const [lichess] = tree;
		// Middlegame tidak punya koleksi, jadi disembunyikan.
		expect(lichess.groups.map((g) => g.name)).toEqual(['Pembukaan', 'Endgame']);
		const endgame = lichess.groups[1];
		expect(endgame.collections.map((c) => c.collection)).toEqual(['queen-endgame']);
		expect(endgame.children.map((g) => [g.path, g.name])).toEqual([['endgame.rook', 'Benteng']]);
		expect(endgame.children[0].collections.map((c) => c.collection)).toEqual(['rook-endgame']);
		expect(endgame.collectionCount).toBe(2);
		expect(endgame.sessionCount).toBe(6);
		expect(lichess.groups[0].sessionCount).toBe(3);
	});

	it('tetap menampilkan koleksi dengan provider atau grup yang tidak dikenal', () => {
		const tree = groupSessionCatalog({
			providers: PROVIDERS,
			active_run: null,
			collections: [
				collection('other-source', 'harvey', 'checkmate'),
				collection('other-source', 'lain', ''),
				collection('chess-tempo', 'x', 'tactics')
			]
		});

		const other = tree.find((p) => p.slug === 'other-source');
		expect(other?.groups.map((g) => g.name)).toEqual(['Checkmate', 'Lainnya']);
		const unknown = tree.find((p) => p.slug === 'chess-tempo');
		expect(unknown?.name).toBe('Chess tempo');
		expect(unknown?.url).toBeUndefined();
		expect(unknown?.groups.map((g) => g.name)).toEqual(['Tactics']);
		const total = tree.flatMap((p) => p.groups).reduce((sum, g) => sum + g.collectionCount, 0);
		expect(total).toBe(3);
	});

	it('membawa url dan lisensi provider untuk kredit sumber', () => {
		const [other] = groupSessionCatalog({
			providers: PROVIDERS,
			active_run: null,
			collections: [collection('other-source', 'uwe', 'tactics')]
		});
		expect(other).toMatchObject({
			url: 'https://example.org/sumber',
			license: 'MIT'
		});
	});

	it('tetap menyusun pohon dari slug bila providers tidak ada di respons', () => {
		const tree = groupSessionCatalog({
			collections: [collection('lichess', 'rook-endgame', 'endgame.rook')]
		} as unknown as PracticeSessionCatalog);
		expect(tree.map((p) => [p.name, p.groups.map((g) => g.name)])).toEqual([['Lichess', ['Rook']]]);
	});

	it('mengembalikan daftar kosong bila tidak ada sesi', () => {
		expect(
			groupSessionCatalog({ providers: PROVIDERS, active_run: null, collections: [] })
		).toEqual([]);
	});

	it('menandai grup dan grup induk yang berisi koleksi dengan run berjalan', () => {
		const [lichess] = groupSessionCatalog({
			providers: PROVIDERS,
			active_run: { id: 7, provider: 'lichess', collection: 'rook-endgame', number: 3 },
			collections: [
				collection('lichess', 'sicilian', 'opening'),
				collection('lichess', 'queen-endgame', 'endgame'),
				collection('lichess', 'rook-endgame', 'endgame.rook', 4, 3)
			]
		});

		const [opening, endgame] = lichess.groups;
		expect(opening.active).toBe(false);
		expect(endgame.active).toBe(true);
		expect(endgame.children[0].active).toBe(true);
		expect(endgame.collections[0].active).toBe(false);
	});
});
