// Memeriksa dan mengindeks konfigurasi sebelum dump dibaca, supaya konfigurasi yang salah gagal
// cepat dengan pesan yang menunjuk kuncinya. Hanya kesalahan yang nyata yang diperiksa di sini;
// hasil akhirnya masih diperiksa lagi oleh `buildDataset` dan `buildRushPool`.

import type { PuzzleGroup } from '#lib/api/puzzle.ts';
import { RUSH_MODE_IDS, type RushMode } from '#lib/api/puzzle-rush.ts';
import type { RatingRange } from '#lib/rush/pool.ts';
import type {
	BandRules,
	EndgameRule,
	KeepFilter,
	LichessRules,
	PhaseRule,
	RushRules,
	SetRule
} from './config.ts';
import { fields, keep, slugify, type LichessRow } from './row.ts';

const MAX_LEVELS = 5;
const GROUP_SEP = '.';
const MAX_GROUP_DEPTH = 2;

/** Rentang rating `min..max` termasuk kedua ujungnya. */
const contains = (range: RatingRange, rating: number) => rating >= range.min && rating <= range.max;

function checkFilter(at: string, filter: KeepFilter) {
	const { min, max } = filter.rating;
	if (!(min >= 1 && max >= min))
		throw new Error(`${at}.rating butuh 1 <= min <= max, dapat ${min}..${max}`);
	for (const key of ['maxRatingDeviation', 'minPopularity', 'minPlays'] as const) {
		if (!Number.isInteger(filter[key]) || filter[key] < 0) {
			throw new Error(`${at}.${key} harus bilangan bulat tidak negatif`);
		}
	}
}

// --- Grup katalog ---

/** Posisi tiap path grup dalam penelusuran depth-first, yaitu urutan tampil grup. */
export function groupPositions(groups: PuzzleGroup[]): Map<string, number> {
	const positions = new Map<string, number>();
	const walk = (parent: string, list: PuzzleGroup[], depth: number) => {
		for (const group of list) {
			const path = parent ? `${parent}${GROUP_SEP}${group.slug}` : group.slug;
			if (!group.slug || group.slug.includes(GROUP_SEP) || group.slug !== slugify(group.slug)) {
				throw new Error(`catalogGroups: slug "${group.slug}" tidak sah`);
			}
			if (positions.has(path)) throw new Error(`catalogGroups: grup "${path}" tercantum dua kali`);
			const children = group.children ?? [];
			if (children.length > 0 && depth === MAX_GROUP_DEPTH) {
				throw new Error(
					`catalogGroups: grup "${path}" lebih dalam dari ${MAX_GROUP_DEPTH} tingkat`
				);
			}
			positions.set(path, positions.size);
			walk(path, children, depth + 1);
		}
	};
	walk('', groups, 1);
	if (positions.size === 0) throw new Error('catalogGroups kosong');
	return positions;
}

// --- Lichess ---

export interface OpeningInfo {
	slug: string;
	name: string;
	/** Tag family untuk opening yang tidak diklaim grup mana pun; kosong untuk opening dari grup. */
	tag: string;
}

export interface PhaseCollection {
	group: string;
	slug: string;
	name: string;
	perLevel: number;
}

export interface LichessPlan {
	filter: KeepFilter;
	levels: RatingRange[];
	/** Set tiap level, searah dengan `levels`. */
	levelSets: SetRule[];
	/** Set tiap warna pemain, diindeks `WHITE` dan `BLACK`. */
	colours: [SetRule, SetRule];
	/** Jatah per warna tiap peringkat; indeks 0 adalah peringkat 1. */
	perColour: number[];
	openingGroup: string;
	groups: PuzzleGroup[];
	groupPositions: Map<string, number>;
	families: Map<string, OpeningInfo>;
	variations: Map<string, OpeningInfo>;
	ignored: Set<string>;
	/** Slug yang sudah dipakai aturan, yang tidak boleh diambil opening dari tag family. */
	reserved: Map<string, string>;
	middlegame: PhaseRule;
	endgames: EndgameRule[];
	endgameGroup: string;
	/** Theme endgame → posisi koleksinya di `endgames`. */
	endgameThemes: Map<string, number>;
	/** Posisi koleksi yang menampung sisanya. */
	rest: number;
}

export function planLichess(rules: LichessRules): LichessPlan {
	const at = 'lichess';
	if (!rules.version) throw new Error(`${at}.version kosong`);
	if (!/^[0-9a-f]{64}$/.test(rules.sha256))
		throw new Error(`${at}.sha256 bukan sha256 heksadesimal`);
	const positions = groupPositions(rules.catalogGroups);
	checkFilter(`${at}.keepOnly`, rules.keepOnly);
	const { levels, levelSets } = planLevels(rules);

	for (const [key, group] of [
		['openings.group', rules.openings.group],
		['middlegame.group', rules.middlegame.group],
		['endgames.group', rules.endgames.group]
	]) {
		if (!positions.has(group))
			throw new Error(`${at}.${key} "${group}" tidak ada di catalogGroups`);
	}

	// Slug koleksi dipakai bersama oleh opening, middlegame, dan endgame.
	const slugs = new Map<string, string>();
	const claim = (key: string, slug: string) => {
		if (!slug || slug !== slugify(slug)) throw new Error(`${at}.${key}: slug "${slug}" tidak sah`);
		const previous = slugs.get(slug);
		if (previous) throw new Error(`${at}.${key}: slug "${slug}" sudah dipakai ${previous}`);
		slugs.set(slug, key);
	};

	const { white, black } = rules.openings.sets;
	for (const [key, set] of [
		['openings.sets.white', white],
		['openings.sets.black', black]
	] as const) {
		if (!set.set || set.set !== slugify(set.set) || !set.name) {
			throw new Error(`${at}.${key} butuh slug set yang sah dan nama`);
		}
	}
	if (white.set === black.set) {
		throw new Error(`${at}.openings.sets: putih dan hitam sama-sama "${white.set}"`);
	}

	const plan: LichessPlan = {
		filter: rules.keepOnly,
		levels,
		levelSets,
		colours: [white, black],
		perColour: planTiers(rules),
		openingGroup: rules.openings.group,
		groups: rules.catalogGroups,
		groupPositions: positions,
		families: new Map(),
		variations: new Map(),
		ignored: new Set(),
		reserved: slugs,
		middlegame: rules.middlegame,
		endgames: rules.endgames.list,
		endgameGroup: rules.endgames.group,
		endgameThemes: new Map(),
		rest: -1
	};

	for (const [key, tags] of [
		['openings.ignore.generic', rules.openings.ignore.generic],
		['openings.ignore.rare', rules.openings.ignore.rare]
	] as const) {
		for (const tag of tags) {
			if (plan.ignored.has(tag)) throw new Error(`${at}.${key}: "${tag}" tercantum dua kali`);
			plan.ignored.add(tag);
		}
	}
	rules.openings.groups.forEach((group, i) => {
		const where = `openings.groups[${i}]`;
		claim(where, group.slug);
		if (!group.name) throw new Error(`${at}.${where}.name kosong`);
		const families = group.families ?? [];
		const variations = group.variations ?? [];
		if (families.length + variations.length === 0) {
			throw new Error(`${at}.${where} (${group.slug}) tanpa family dan tanpa variation`);
		}
		const info: OpeningInfo = { slug: group.slug, name: group.name, tag: '' };
		for (const [tags, into] of [
			[families, plan.families],
			[variations, plan.variations]
		] as const) {
			for (const tag of tags) {
				const owner = into.get(tag);
				if (owner) throw new Error(`${at}.${where}: tag "${tag}" sudah diklaim "${owner.slug}"`);
				into.set(tag, info);
			}
		}
		for (const tag of families) {
			if (plan.ignored.has(tag)) {
				throw new Error(`${at}.${where}: family "${tag}" juga ada di openings.ignore`);
			}
		}
	});

	claim('middlegame', rules.middlegame.slug);
	checkPhase(at, 'middlegame', rules.middlegame.name, rules.middlegame.perLevel);
	rules.endgames.list.forEach((endgame, i) => {
		const where = `endgames.list[${i}]`;
		claim(where, endgame.slug);
		checkPhase(at, where, endgame.name, endgame.perLevel);
		if (endgame.themes === 'rest') {
			if (plan.rest >= 0) {
				throw new Error(
					`${at}.${where}: "${rules.endgames.list[plan.rest].slug}" dan "${endgame.slug}" sama-sama menampung sisa`
				);
			}
			plan.rest = i;
			return;
		}
		if (endgame.themes.length === 0) throw new Error(`${at}.${where}.themes kosong`);
		for (const theme of endgame.themes) {
			const owner = plan.endgameThemes.get(theme);
			if (owner !== undefined) {
				throw new Error(
					`${at}.${where}: theme "${theme}" sudah diklaim "${rules.endgames.list[owner].slug}"`
				);
			}
			plan.endgameThemes.set(theme, i);
		}
	});
	if (plan.rest < 0)
		throw new Error(`${at}.endgames.list tidak punya koleksi dengan themes "rest"`);
	return plan;
}

function checkPhase(at: string, key: string, name: string, perLevel: number) {
	if (!name) throw new Error(`${at}.${key}.name kosong`);
	if (!Number.isInteger(perLevel) || perLevel < 1) {
		throw new Error(`${at}.${key}.perLevel minimal 1, dapat ${perLevel}`);
	}
}

/** Level harus bersambung tanpa celah atau tumpang tindih dan menutup `keepOnly.rating` persis. */
function planLevels(rules: LichessRules) {
	const { levels: list, keepOnly } = rules;
	if (list.length === 0 || list.length > MAX_LEVELS) {
		throw new Error(
			`lichess.levels harus berisi 1 sampai ${MAX_LEVELS} level, dapat ${list.length}`
		);
	}
	const levels: RatingRange[] = [];
	const levelSets: SetRule[] = [];
	const seen = new Set<string>();
	let next = keepOnly.rating.min;
	list.forEach((level, i) => {
		const at = `lichess.levels[${i}]`;
		if (!level.set || level.set !== slugify(level.set)) {
			throw new Error(`${at}.set "${level.set}" bukan slug yang sah`);
		}
		if (seen.has(level.set)) throw new Error(`${at}.set "${level.set}" tercantum dua kali`);
		if (!level.name) throw new Error(`${at}.name kosong`);
		if (level.rating.min !== next) {
			throw new Error(
				`${at}.rating.min harus ${next}, tepat sesudah level sebelumnya (atau keepOnly.rating.min), dapat ${level.rating.min}`
			);
		}
		if (level.rating.max < level.rating.min) {
			throw new Error(`${at}.rating.max ${level.rating.max} di bawah min ${level.rating.min}`);
		}
		seen.add(level.set);
		levels.push(level.rating);
		levelSets.push({ set: level.set, name: level.name });
		next = level.rating.max + 1;
	});
	if (next - 1 !== keepOnly.rating.max) {
		throw new Error(
			`lichess.levels berakhir di ${next - 1}, keepOnly.rating.max ${keepOnly.rating.max}`
		);
	}
	return { levels, levelSets };
}

/** Tier harus menutup peringkat 1 sampai `takeTop` berurutan. */
function planTiers(rules: LichessRules): number[] {
	const { takeTop, tiers } = rules.openings;
	if (!Number.isInteger(takeTop) || takeTop < 1) {
		throw new Error(`lichess.openings.takeTop minimal 1, dapat ${takeTop}`);
	}
	if (tiers.length === 0) throw new Error('lichess.openings.tiers kosong');
	const perColour: number[] = [];
	tiers.forEach((tier, i) => {
		const at = `lichess.openings.tiers[${i}]`;
		if (tier.from !== perColour.length + 1) {
			throw new Error(`${at}.from harus ${perColour.length + 1}, tepat sesudah tier sebelumnya`);
		}
		if (tier.to < tier.from) throw new Error(`${at}: to ${tier.to} di bawah from ${tier.from}`);
		if (!Number.isInteger(tier.perColour) || tier.perColour < 1) {
			throw new Error(`${at}.perColour minimal 1, dapat ${tier.perColour}`);
		}
		for (let rank = tier.from; rank <= tier.to; rank++) perColour.push(tier.perColour);
	});
	if (perColour.length !== takeTop) {
		throw new Error(
			`lichess.openings.tiers berakhir di peringkat ${perColour.length}, takeTop ${takeTop}`
		);
	}
	return perColour;
}

/** Level (indeks dari 0) sebuah rating, atau `null` bila tidak ada level yang memuatnya. */
export function levelOf(plan: LichessPlan, rating: number): number | null {
	const index = plan.levels.findIndex((range) => contains(range, rating));
	return index < 0 ? null : index;
}

/**
 * Opening dari nilai `OpeningTags` ("Family Family_Variation"). Tag variation milik sebuah grup
 * menang atas tag family, supaya opening nyata yang diarsipkan di family generik tetap ketemu.
 * Family yang tidak diklaim dan tidak diabaikan jadi opening sendiri, dinamai dari tag-nya.
 */
export function lookupOpening(plan: LichessPlan, openingTags: string): OpeningInfo | null {
	const tags = fields(openingTags);
	if (tags.length === 0) return null;
	for (const tag of tags.slice(1)) {
		const info = plan.variations.get(tag);
		if (info) return info;
	}
	const family = tags[0];
	const claimed = plan.families.get(family);
	if (claimed) return claimed;
	if (plan.ignored.has(family)) return null;
	return { slug: slugify(family), name: family.replaceAll('_', ' '), tag: family };
}

/** Slug koleksi endgame: yang diklaim paling atas di daftar, selain itu yang menampung sisa. */
export function endgameSlug(plan: LichessPlan, themes: string): string {
	let best = -1;
	for (const theme of fields(themes)) {
		const index = plan.endgameThemes.get(theme);
		if (index !== undefined && (best < 0 || index < best)) best = index;
	}
	return plan.endgames[best < 0 ? plan.rest : best].slug;
}

/** Koleksi middlegame, lalu endgame menurut urutannya. */
export function phaseCollections(plan: LichessPlan): PhaseCollection[] {
	const { middlegame } = plan;
	return [
		{
			group: middlegame.group,
			slug: middlegame.slug,
			name: middlegame.name,
			perLevel: middlegame.perLevel
		},
		...plan.endgames.map((endgame) => ({
			group: plan.endgameGroup,
			slug: endgame.slug,
			name: endgame.name,
			perLevel: endgame.perLevel
		}))
	];
}

/**
 * Mencatat opening yang ditemukan di `openings`. Opening dari tag family tidak boleh memakai slug
 * aturan (`reserved`) atau slug family lain.
 */
export function registerOpening(
	plan: LichessPlan,
	openings: Map<string, OpeningInfo>,
	opening: OpeningInfo
) {
	const previous = openings.get(opening.slug);
	if (previous) {
		if (previous.tag !== opening.tag) {
			throw new Error(
				`family "${previous.tag}" dan "${opening.tag}" sama-sama berslug "${opening.slug}"; letakkan di openings.groups`
			);
		}
		return;
	}
	const owner = plan.reserved.get(opening.slug);
	if (opening.tag !== '' && owner) {
		throw new Error(
			`family "${opening.tag}" berslug "${opening.slug}", slug milik ${owner}; klaim di sebuah grup atau abaikan`
		);
	}
	openings.set(opening.slug, opening);
}

/** Puzzle lolos filter kualitas Lichess. */
export const passes = (plan: LichessPlan, row: LichessRow) => keep(plan.filter, row);

// --- Band rating latihan ---

export interface Band {
	/** Batas bawah rating band, juga kuncinya. */
	key: number;
	rating: RatingRange;
	/** Filter kualitas rentang `quality` yang memuat band ini, dengan rating band. */
	filter: KeepFilter;
}

export interface BandPlan {
	rating: RatingRange;
	width: number;
	bands: Band[];
}

/**
 * Band selebar `width` yang menutup `bands.rating`, masing-masing dengan filter kualitasnya.
 * Rentang `quality` harus bersambung tanpa celah atau tumpang tindih, berakhir di tepi band, dan
 * menutup `bands.rating` persis.
 */
export function planBands(rules: BandRules, quality: KeepFilter[]): BandPlan {
	const { rating, width } = rules;
	if (!(Number.isInteger(rating.min) && rating.min >= 1 && rating.max >= rating.min)) {
		throw new Error(`bands.rating butuh 1 <= min <= max, dapat ${rating.min}..${rating.max}`);
	}
	if (!Number.isInteger(width) || width < 1)
		throw new Error(`bands.width minimal 1, dapat ${width}`);
	if ((rating.max - rating.min + 1) % width !== 0) {
		throw new Error(
			`bands.rating ${rating.min}..${rating.max} bukan kelipatan bands.width ${width}`
		);
	}
	if (quality.length === 0) throw new Error('lichess.quality kosong');

	const bands: Band[] = [];
	let next = rating.min;
	quality.forEach((filter, i) => {
		const at = `lichess.quality[${i}]`;
		const { min: lo, max: hi } = filter.rating;
		checkFilter(at, filter);
		if (lo < next) {
			throw new Error(
				`${at}.rating ${lo}-${hi} tumpang tindih dengan rentang sebelumnya; harus mulai di ${next}`
			);
		}
		if (lo > next) {
			throw new Error(
				`${at}.rating ${lo}-${hi} meninggalkan celah ${next}-${lo - 1}; harus mulai di ${next}`
			);
		}
		if (hi > rating.max) {
			throw new Error(`${at}.rating ${lo}-${hi} melewati bands.rating.max ${rating.max}`);
		}
		if ((hi + 1 - rating.min) % width !== 0) {
			throw new Error(`${at}.rating.max ${hi} tidak jatuh di tepi band selebar ${width}`);
		}
		for (let start = lo; start <= hi; start += width) {
			const range = { min: start, max: start + width - 1 };
			bands.push({ key: start, rating: range, filter: { ...filter, rating: range } });
		}
		next = hi + 1;
	});
	if (next - 1 !== rating.max) {
		throw new Error(`lichess.quality berakhir di ${next - 1}, bands.rating.max ${rating.max}`);
	}
	return { rating, width, bands };
}

/** Indeks band sebuah rating, atau `null` bila di luar `bands.rating`. */
export function bandOf(plan: BandPlan, rating: number): number | null {
	if (!contains(plan.rating, rating)) return null;
	return Math.floor((rating - plan.rating.min) / plan.width);
}

// --- Puzzle Rush ---

/** Tag panjang solusi di dump Lichess. */
const LENGTHS = ['oneMove', 'short', 'long', 'veryLong'];

export interface RushBucketPlan {
	rating: RatingRange;
	filter: KeepFilter;
	quota: number;
	lengths: Set<string>;
	/** Paling banyak puzzle satu tema di bucket ini. */
	themeCap: number;
}

export interface RushStep {
	bucket: number;
	count: number;
}

export interface RushPlan {
	rating: RatingRange;
	width: number;
	buckets: RushBucketPlan[];
	ignore: Set<string>;
	maxShare: number;
	ladders: Record<RushMode, RushStep[]>;
}

export const bucketName = (range: RatingRange) => `${range.min}-${range.max}`;

export function planRush(rules: RushRules): RushPlan {
	const { rating, bucketWidth: width, themeCap } = rules;
	if (!(rating.min >= 1 && rating.max >= rating.min)) {
		throw new Error(`rush.rating butuh 1 <= min <= max, dapat ${rating.min}..${rating.max}`);
	}
	if (!Number.isInteger(width) || width < 1)
		throw new Error(`rush.bucketWidth minimal 1, dapat ${width}`);
	if ((rating.max - rating.min + 1) % width !== 0) {
		throw new Error(
			`rush.rating ${rating.min}..${rating.max} bukan kelipatan bucketWidth ${width}`
		);
	}
	if (!(themeCap.maxShare >= 1 && themeCap.maxShare <= 100)) {
		throw new Error(`rush.themeCap.maxShare harus persen 1 sampai 100, dapat ${themeCap.maxShare}`);
	}
	if (rules.ranges.length === 0) throw new Error('rush.ranges kosong');

	const ignore = new Set<string>();
	for (const theme of themeCap.ignore) {
		if (!theme || /\s/.test(theme)) throw new Error(`rush.themeCap.ignore: "${theme}" bukan tema`);
		if (ignore.has(theme)) throw new Error(`rush.themeCap.ignore: "${theme}" tercantum dua kali`);
		ignore.add(theme);
	}

	const buckets: RushBucketPlan[] = [];
	let next = rating.min;
	rules.ranges.forEach((range, i) => {
		const at = `rush.ranges[${i}]`;
		const { min: lo, max: hi } = range.rating;
		checkFilter(at, { ...range, rating: range.rating });
		if (!Number.isInteger(range.perBucket) || range.perBucket < 1) {
			throw new Error(`${at}.perBucket minimal 1, dapat ${range.perBucket}`);
		}
		if (range.lengths.length === 0) throw new Error(`${at}.lengths kosong`);
		if (lo < next) {
			throw new Error(
				`${at}.rating ${lo}-${hi} tumpang tindih dengan rentang sebelumnya; harus mulai di ${next}`
			);
		}
		if (lo > next) {
			throw new Error(
				`${at}.rating ${lo}-${hi} meninggalkan celah ${next}-${lo - 1}; harus mulai di ${next}`
			);
		}
		if (hi > rating.max)
			throw new Error(`${at}.rating ${lo}-${hi} melewati rating.max ${rating.max}`);
		if ((hi + 1 - rating.min) % width !== 0) {
			throw new Error(`${at}.rating.max ${hi} tidak jatuh di tepi bucket selebar ${width}`);
		}
		const lengths = new Set<string>();
		for (const length of range.lengths) {
			if (!LENGTHS.includes(length)) {
				throw new Error(`${at}.lengths: "${length}" bukan salah satu dari ${LENGTHS.join(', ')}`);
			}
			if (lengths.has(length)) throw new Error(`${at}.lengths: "${length}" tercantum dua kali`);
			lengths.add(length);
		}
		const cap = Math.floor((range.perBucket * themeCap.maxShare) / 100);
		if (cap < 1) {
			throw new Error(
				`${at}: ${themeCap.maxShare}% dari perBucket ${range.perBucket} tidak menyisakan puzzle per tema`
			);
		}
		for (let start = lo; start <= hi; start += width) {
			buckets.push({
				rating: { min: start, max: start + width - 1 },
				filter: {
					rating: { min: start, max: start + width - 1 },
					maxRatingDeviation: range.maxRatingDeviation,
					minPopularity: range.minPopularity,
					minPlays: range.minPlays
				},
				quota: range.perBucket,
				lengths,
				themeCap: cap
			});
		}
		next = hi + 1;
	});
	if (next - 1 !== rating.max)
		throw new Error(`rush.ranges berakhir di ${next - 1}, rating.max ${rating.max}`);

	const plan: RushPlan = {
		rating,
		width,
		buckets,
		ignore,
		maxShare: themeCap.maxShare,
		ladders: {} as RushPlan['ladders']
	};
	planLadders(plan, rules);
	return plan;
}

/** Indeks bucket sebuah rating, atau `null` bila di luar pool. */
export function bucketOf(plan: RushPlan, rating: number): number | null {
	if (!contains(plan.rating, rating)) return null;
	return Math.floor((rating - plan.rating.min) / plan.width);
}

/** Bucket menerima baris yang lolos filternya dan punya salah satu panjang solusinya. */
export function accepts(bucket: RushBucketPlan, row: LichessRow): boolean {
	return keep(bucket.filter, row) && fields(row.themes).some((theme) => bucket.lengths.has(theme));
}

/** Tema baris yang dihitung batas tema, masing-masing sekali. */
export function countedThemes(plan: RushPlan, themes: string): string[] {
	return [...new Set(fields(themes))].filter((theme) => !plan.ignore.has(theme));
}

/**
 * Setiap mode, dan tidak ada yang lain, wajib punya tangga. Rentang tangga naik tanpa tumpang
 * tindih (bucket boleh dilewati), berakhir di tepi bucket di dalam pool, dan mengambil dari tiap
 * bucket sedikitnya satu dan paling banyak jatah bucket itu.
 */
function planLadders(plan: RushPlan, rules: RushRules) {
	for (const mode of Object.keys(rules.ladders)) {
		if (!(RUSH_MODE_IDS as readonly string[]).includes(mode)) {
			throw new Error(
				`rush.ladders: mode "${mode}" tidak dikenal; modenya ${RUSH_MODE_IDS.join(', ')}`
			);
		}
	}
	for (const mode of RUSH_MODE_IDS) {
		const ranges = rules.ladders[mode] as RushRules['ladders'][RushMode] | undefined;
		if (!ranges?.length) throw new Error(`rush.ladders.${mode} tidak ada atau kosong`);
		const steps: RushStep[] = [];
		let next = plan.rating.min;
		ranges.forEach((range, i) => {
			const at = `rush.ladders.${mode}[${i}]`;
			const { min: lo, max: hi } = range.rating;
			if (hi < lo) throw new Error(`${at}.rating ${lo}-${hi} butuh min <= max`);
			const first = bucketOf(plan, lo);
			const last = bucketOf(plan, hi);
			if (first === null || last === null) {
				throw new Error(
					`${at}.rating ${lo}-${hi} di luar pool ${plan.rating.min}-${plan.rating.max}`
				);
			}
			if (plan.buckets[first].rating.min !== lo || plan.buckets[last].rating.max !== hi) {
				throw new Error(
					`${at}.rating ${lo}-${hi} tidak mulai dan berakhir di tepi bucket selebar ${plan.width}`
				);
			}
			if (lo < next) {
				throw new Error(
					`${at}.rating ${lo}-${hi} tumpang tindih atau mendahului rentang sebelumnya`
				);
			}
			if (!Number.isInteger(range.perBucket) || range.perBucket < 1) {
				throw new Error(`${at}.perBucket minimal 1, dapat ${range.perBucket}`);
			}
			for (let bucket = first; bucket <= last; bucket++) {
				const { quota } = plan.buckets[bucket];
				if (range.perBucket > quota) {
					throw new Error(
						`${at}: perBucket ${range.perBucket} melebihi jatah ${quota} bucket ${bucketName(plan.buckets[bucket].rating)}`
					);
				}
				steps.push({ bucket, count: range.perBucket });
			}
			next = hi + 1;
		});
		plan.ladders[mode] = steps;
	}
}
