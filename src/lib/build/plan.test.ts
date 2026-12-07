import { describe, expect, it } from 'vitest';
import { config } from '../../../scripts/dataset.config.ts';
import type { DatasetConfig } from './config.ts';
import {
	accepts,
	bandOf,
	bucketOf,
	countedThemes,
	endgameSlug,
	groupPositions,
	lookupOpening,
	planBands,
	planLichess,
	planRush
} from './plan.ts';
import type { LichessRow } from './row.ts';

const clone = () => structuredClone<DatasetConfig>(config);

describe('konfigurasi bawaan', () => {
	it('lolos pemeriksaan', () => {
		const plan = planLichess(config.lichess, config.bands);
		const rush = planRush(config.rush);

		expect(plan.bands.bands).toHaveLength(13);
		expect(plan.perColour).toEqual([...Array<number>(10).fill(100), ...Array<number>(10).fill(50)]);
		expect(rush.buckets).toHaveLength(20);
		expect(rush.buckets.every((bucket) => bucket.quota === 500 && bucket.themeCap === 125)).toBe(
			true
		);
	});

	it('memberi tiap mode tangga 100 puzzle', () => {
		const { ladders } = planRush(config.rush);
		const total = (mode: keyof typeof ladders) =>
			ladders[mode].reduce((sum, step) => sum + step.count, 0);

		expect([total('blitz_3m'), total('blitz_5m'), total('survival')]).toEqual([100, 100, 100]);
	});
});

describe('planLichess', () => {
	it('menolak tier yang tidak menutup peringkat sampai takeTop', () => {
		const rules = clone();
		rules.lichess.openings.tiers[1].to = 19;

		expect(() => planLichess(rules.lichess, rules.bands)).toThrow('takeTop 20');
	});

	it('menolak slug koleksi ganda dan lebih dari satu "rest"', () => {
		const duplicate = clone();
		duplicate.lichess.openings.groups[0].slug = 'middlegame';
		expect(() => planLichess(duplicate.lichess, duplicate.bands)).toThrow(
			'slug "middlegame" sudah dipakai'
		);

		const twoRest = clone();
		twoRest.lichess.endgames.list[0].themes = 'rest';
		expect(() => planLichess(twoRest.lichess, twoRest.bands)).toThrow('sama-sama menampung sisa');
	});

	it('menolak theme endgame yang diklaim dua koleksi', () => {
		const rules = clone();
		rules.lichess.endgames.list[1].themes = ['rookEndgame'];

		expect(() => planLichess(rules.lichess, rules.bands)).toThrow(
			'theme "rookEndgame" sudah diklaim'
		);
	});

	it('menolak family yang diklaim grup tetapi juga diabaikan', () => {
		const rules = clone();
		rules.lichess.openings.ignore.rare.push('Italian_Game');

		expect(() => planLichess(rules.lichess, rules.bands)).toThrow('juga ada di openings.ignore');
	});

	it('menolak grup katalog yang tidak ada dan sha256 yang bukan sidik jari', () => {
		const group = clone();
		group.lichess.middlegame.group = 'tidak-ada';
		expect(() => planLichess(group.lichess, group.bands)).toThrow('tidak ada di catalogGroups');

		const digest = clone();
		digest.lichess.sha256 = 'abc';
		expect(() => planLichess(digest.lichess, digest.bands)).toThrow('sha256');
	});
});

describe('planBands', () => {
	const plan = (rules: DatasetConfig) => planBands(rules.bands, rules.lichess.quality);

	it('memotong rentang bawaan jadi 13 band dengan filter rentangnya', () => {
		const { bands } = plan(config);

		expect(bands.map((band) => band.key)).toEqual([
			400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800
		]);
		expect(bands[0].filter).toEqual({
			rating: { min: 400, max: 599 },
			maxRatingDeviation: 100,
			minPopularity: 80,
			minPlays: 300
		});
		expect(bands[3].filter.minPlays).toBe(1000);
		expect(bands[12].filter.rating).toEqual({ min: 2800, max: 2999 });
	});

	it('menolak rentang yang bukan kelipatan lebar band', () => {
		const rules = clone();
		rules.bands.width = 300;

		expect(() => plan(rules)).toThrow('bukan kelipatan bands.width 300');
	});

	it('menolak rentang quality yang bercelah, tumpang tindih, atau tidak di tepi band', () => {
		const gap = clone();
		gap.lichess.quality[1].rating.min = 1200;
		expect(() => plan(gap)).toThrow('quality[1].rating 1200-1999 meninggalkan celah 1000-1199');

		const overlap = clone();
		overlap.lichess.quality[1].rating.min = 800;
		expect(() => plan(overlap)).toThrow('quality[1].rating 800-1999 tumpang tindih');

		const edge = clone();
		edge.lichess.quality[0].rating.max = 1099;
		edge.lichess.quality[1].rating.min = 1100;
		expect(() => plan(edge)).toThrow('quality[0].rating.max 1099 tidak jatuh di tepi band');
	});

	it('menolak quality yang tidak menutup sampai rating.max', () => {
		const short = clone();
		short.lichess.quality[2].rating.max = 2799;
		expect(() => plan(short)).toThrow('quality berakhir di 2799, bands.rating.max 2999');

		const long = clone();
		long.lichess.quality[2].rating.max = 3199;
		expect(() => plan(long)).toThrow('melewati bands.rating.max 2999');
	});

	it('menentukan band dari rating, termasuk di batas, dan null di luar rentang', () => {
		const bands = plan(config);

		expect([400, 599, 600, 1999, 2000, 2999].map((r) => bandOf(bands, r))).toEqual([
			0, 0, 1, 7, 8, 12
		]);
		expect(bandOf(bands, 399)).toBeNull();
		expect(bandOf(bands, 3000)).toBeNull();
	});
});

describe('planLichess band', () => {
	it('menolak jatah per band yang bukan bilangan bulat positif', () => {
		const tier = clone();
		tier.lichess.openings.tiers[0].perColourPerBand = 0;
		expect(() => planLichess(tier.lichess, tier.bands)).toThrow('perColourPerBand minimal 1');

		const phase = clone();
		phase.lichess.endgames.list[0].perBand = 1.5;
		expect(() => planLichess(phase.lichess, phase.bands)).toThrow('perBand minimal 1');
	});

	it('memeriksa band dan quality lewat planBands', () => {
		const rules = clone();
		rules.lichess.quality[2].rating.max = 2799;

		expect(() => planLichess(rules.lichess, rules.bands)).toThrow('quality berakhir di 2799');
	});
});

describe('lookupOpening', () => {
	const plan = planLichess(config.lichess, config.bands);

	it('memilih grup lewat tag family', () => {
		expect(lookupOpening(plan, 'Italian_Game Italian_Game_Two_Knights_Defense')).toMatchObject({
			slug: 'italian-game',
			tag: ''
		});
	});

	it('memenangkan tag variation milik grup atas family yang diabaikan', () => {
		expect(lookupOpening(plan, 'Queens_Pawn_Game Queens_Pawn_Game_London_System')).toMatchObject({
			slug: 'london-system'
		});
	});

	it('membuang family yang diabaikan dan baris tanpa tag opening', () => {
		expect(lookupOpening(plan, 'Kings_Pawn_Game Kings_Pawn_Game_Leonardis_Variation')).toBeNull();
		expect(lookupOpening(plan, '')).toBeNull();
	});

	it('menjadikan family yang tidak diklaim sebagai opening sendiri', () => {
		expect(lookupOpening(plan, 'Sicilian_Defense Sicilian_Defense_Najdorf_Variation')).toEqual({
			slug: 'sicilian-defense',
			name: 'Sicilian Defense',
			tag: 'Sicilian_Defense'
		});
	});
});

describe('endgameSlug', () => {
	const plan = planLichess(config.lichess, config.bands);

	it('memilih koleksi yang ditulis paling atas bila beberapa theme cocok', () => {
		expect(endgameSlug(plan, 'endgame pawnEndgame rookEndgame')).toBe('rook-endgame');
		expect(endgameSlug(plan, 'endgame queenRookEndgame queenEndgame')).toBe('queen-rook-endgame');
	});

	it('menampung puzzle tanpa theme koleksi di mixed-endgame', () => {
		expect(endgameSlug(plan, 'endgame fork short')).toBe('mixed-endgame');
	});
});

describe('groupPositions', () => {
	it('mengurutkan grup depth-first dan menolak slug atau kedalaman yang tidak sah', () => {
		expect([
			...groupPositions([
				{ slug: 'a', name: 'A', children: [{ slug: 'b', name: 'B' }] },
				{ slug: 'c', name: 'C' }
			])
		]).toEqual([
			['a', 0],
			['a.b', 1],
			['c', 2]
		]);
		expect(() => groupPositions([{ slug: 'a.b', name: 'A' }])).toThrow('tidak sah');
		expect(() =>
			groupPositions([
				{
					slug: 'a',
					name: 'A',
					children: [{ slug: 'b', name: 'B', children: [{ slug: 'c', name: 'C' }] }]
				}
			])
		).toThrow('lebih dalam');
	});
});

describe('planRush', () => {
	it('menolak rentang yang bertumpuk atau berlubang', () => {
		const overlap = clone();
		overlap.rush.ranges[1].rating.min = 900;
		expect(() => planRush(overlap.rush)).toThrow('tumpang tindih');

		const gap = clone();
		gap.rush.ranges[1].rating.min = 1100;
		expect(() => planRush(gap.rush)).toThrow('celah');
	});

	it('menolak tangga yang mengambil lebih dari jatah bucket atau tidak ada', () => {
		const over = clone();
		over.rush.ladders.survival[0].perBucket = 501;
		expect(() => planRush(over.rush)).toThrow('melebihi jatah 500');

		const missing = clone();
		missing.rush.ladders.survival = [];
		expect(() => planRush(missing.rush)).toThrow('rush.ladders.survival');
	});

	it('menolak panjang solusi yang tidak dikenal dan batas tema yang tidak menyisakan puzzle', () => {
		const length = clone();
		length.rush.ranges[0].lengths = ['panjang'];
		expect(() => planRush(length.rush)).toThrow('"panjang" bukan salah satu');

		const cap = clone();
		cap.rush.themeCap.maxShare = 1;
		cap.rush.ranges[0].perBucket = 50;
		expect(() => planRush(cap.rush)).toThrow('tidak menyisakan puzzle per tema');
	});

	it('menentukan bucket, menerima baris, dan menghitung tema sekali', () => {
		const plan = planRush(config.rush);
		const row = (over: Partial<LichessRow>): LichessRow => ({
			id: 'a',
			fen: '',
			moves: '',
			rating: 650,
			ratingDeviation: 100,
			popularity: 80,
			plays: 300,
			themes: 'oneMove fork',
			openingTags: '',
			...over
		});

		expect([599, 600, 699, 700, 2599, 2600].map((r) => bucketOf(plan, r))).toEqual([
			null,
			0,
			0,
			1,
			19,
			null
		]);
		expect(accepts(plan.buckets[0], row({}))).toBe(true);
		// Bucket terendah hanya menerima solusi pendek, dan tepat di batas kualitasnya.
		expect(accepts(plan.buckets[0], row({ themes: 'long fork' }))).toBe(false);
		expect(accepts(plan.buckets[0], row({ plays: 299 }))).toBe(false);
		expect(countedThemes(plan, 'oneMove middlegame fork fork pin')).toEqual(['fork', 'pin']);
	});
});
