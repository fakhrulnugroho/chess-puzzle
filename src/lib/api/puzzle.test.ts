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
	type PuzzleGroup
} from './puzzle';

const SESSION_REF = { collection: 'tactics-set', number: 12 };

describe('formatSessionRef / parseSessionRef', () => {
	it('bolak-balik tanpa kehilangan slug dan nomor', () => {
		expect(formatSessionRef(SESSION_REF)).toBe('tactics-set/12');
		expect(parseSessionRef(formatSessionRef(SESSION_REF))).toEqual(SESSION_REF);
	});

	it('AC-6: round-trip collection bergaris miring', () => {
		const ref = { collection: 'a/b', number: 3 };
		expect(parseSessionRef(formatSessionRef(ref))).toEqual(ref);
	});

	it('AC-6: parseSessionRef mengembalikan null bila decode bagian gagal', () => {
		expect(parseSessionRef('%E0%A4%A/1')).toBeNull();
	});

	it('membaca link lama berprefiks lichess', () => {
		expect(parseSessionRef('lichess/tactics-set/12')).toEqual(SESSION_REF);
		expect(parseSessionRef('lichess/a%2Fb/3')).toEqual({ collection: 'a/b', number: 3 });
	});

	it.each([
		null,
		'',
		'a',
		'a/b/1',
		'lichess/a/b/1',
		'other-source/a/1',
		'/1',
		'a/0',
		'a/-1',
		'a/1.5',
		'a/x',
		'a/01',
		'a/ 1',
		'lichess//1'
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
	const SOURCE = { name: 'Lichess', url: 'https://lichess.org', license: 'CC0-1.0' };
	const GROUPS: PuzzleGroup[] = [
		{ slug: 'opening', name: 'Pembukaan' },
		{
			slug: 'endgame',
			name: 'Endgame',
			children: [{ slug: 'rook', name: 'Benteng' }]
		},
		{ slug: 'middlegame', name: 'Middlegame' }
	];

	function collection(
		slug: string,
		group: string,
		sessions = 2,
		activeSession?: number
	): PracticeSessionCollection {
		return {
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

	const catalog = (
		collections: PracticeSessionCollection[],
		active_run: PracticeSessionCatalog['active_run'] = null
	): PracticeSessionCatalog => ({ source: SOURCE, groups: GROUPS, active_run, collections });

	it('mengelompokkan per grup dengan urutan dari katalog', () => {
		const groups = groupSessionCatalog(
			catalog([
				collection('queen-endgame', 'endgame'),
				collection('sicilian', 'opening', 3),
				collection('rook-endgame', 'endgame.rook', 4)
			])
		);

		// Middlegame tidak punya koleksi, jadi disembunyikan.
		expect(groups.map((g) => g.name)).toEqual(['Pembukaan', 'Endgame']);
		const endgame = groups[1];
		expect(endgame.collections.map((c) => c.collection)).toEqual(['queen-endgame']);
		expect(endgame.children.map((g) => [g.path, g.name])).toEqual([['endgame.rook', 'Benteng']]);
		expect(endgame.children[0].collections.map((c) => c.collection)).toEqual(['rook-endgame']);
		expect(endgame.collectionCount).toBe(2);
		expect(endgame.sessionCount).toBe(6);
		expect(groups[0].sessionCount).toBe(3);
	});

	it('tetap menampilkan koleksi dengan grup yang tidak dikenal', () => {
		const groups = groupSessionCatalog(
			catalog([collection('harvey', 'checkmate'), collection('lain', '')])
		);
		expect(groups.map((g) => g.name)).toEqual(['Checkmate', 'Lainnya']);
		expect(groups.reduce((sum, g) => sum + g.collectionCount, 0)).toBe(2);
	});

	it('tetap menyusun pohon dari slug bila groups tidak ada di katalog', () => {
		const groups = groupSessionCatalog({
			collections: [collection('rook-endgame', 'endgame.rook')]
		} as unknown as PracticeSessionCatalog);
		expect(groups.map((g) => g.name)).toEqual(['Rook']);
	});

	it('mengembalikan daftar kosong bila tidak ada sesi', () => {
		expect(groupSessionCatalog(catalog([]))).toEqual([]);
	});

	it('menandai grup dan grup induk yang berisi koleksi dengan run berjalan', () => {
		const [opening, endgame] = groupSessionCatalog(
			catalog(
				[
					collection('sicilian', 'opening'),
					collection('queen-endgame', 'endgame'),
					collection('rook-endgame', 'endgame.rook', 4, 3)
				],
				{ id: 7, collection: 'rook-endgame', number: 3 }
			)
		);

		expect(opening.active).toBe(false);
		expect(endgame.active).toBe(true);
		expect(endgame.children[0].active).toBe(true);
		expect(endgame.collections[0].active).toBe(false);
	});
});
