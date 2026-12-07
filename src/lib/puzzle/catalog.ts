// Aturan tampilan katalog sesi di layar pilih koleksi dan detail koleksi. Fungsi murni, tanpa
// state, agar bisa dites tanpa komponen.

import type {
	PracticeSessionCatalog,
	PracticeSessionCollection,
	PracticeSessionInfo,
	PuzzleGroup,
	SessionGroupNode
} from '#lib/api/puzzle.ts';
import { decodeRefParts, humanizeSlug } from '#lib/api/puzzle.ts';

/** Satu koleksi diidentifikasi oleh slug-nya. */
export interface CollectionRef {
	collection: string;
}

/**
 * Ref koleksi ke nilai query `?k=`, mis. `alekhine-defense`. Slug di-encode, sama seperti
 * `formatSessionRef`.
 */
export function formatCollectionRef({ collection }: CollectionRef): string {
	return encodeURIComponent(collection);
}

/**
 * Kebalikan `formatCollectionRef`, juga untuk bentuk lama `lichess/<koleksi>`; null bila formatnya
 * salah atau decode gagal.
 */
export function parseCollectionRef(value: string | null): CollectionRef | null {
	const decoded = decodeRefParts(value, 1);
	return decoded ? { collection: decoded[0] } : null;
}

export interface CollectionProgress {
	/** Jumlah sesi yang pernah diselesaikan paling tidak sekali. */
	completed: number;
	total: number;
	/** Rasio 0–1; 0 bila koleksi tidak berisi sesi. */
	ratio: number;
	/** Sesi yang sedang berjalan, atau sesi pertama yang belum pernah selesai. Null bila semua selesai. */
	next: number | null;
	/** `next` adalah sesi yang sedang berjalan. */
	nextActive: boolean;
}

export function collectionProgress(
	collection: Pick<PracticeSessionCollection, 'sessions'>
): CollectionProgress {
	const { sessions } = collection;
	const completed = sessions.filter((session) => session.completed_runs > 0).length;
	const active = sessions.find((session) => session.active);
	const next = active ?? sessions.find((session) => session.completed_runs === 0);
	return {
		completed,
		total: sessions.length,
		ratio: sessions.length > 0 ? completed / sessions.length : 0,
		next: next?.number ?? null,
		nextActive: Boolean(active)
	};
}

/** Riwayat sesi hanya berisi sesuatu bila sesi pernah selesai atau sedang berjalan. */
export const hasSessionHistory = (session: PracticeSessionInfo) =>
	session.completed_runs > 0 || session.active;

/** Jumlah puzzle per sesi yang paling sering muncul; jumlah lain ditampilkan di petaknya. */
export function typicalSessionSize(sessions: PracticeSessionInfo[]): number | null {
	const tally = new Map<number, number>();
	let best: number | null = null;
	for (const { count } of sessions) {
		const seen = (tally.get(count) ?? 0) + 1;
		tally.set(count, seen);
		if (best === null || seen > (tally.get(best) ?? 0)) best = count;
	}
	return best;
}

/** Ukuran blok petak sesi di layar detail koleksi. */
export const SESSION_BLOCK_SIZE = 50;

export interface SessionBlock {
	/** Nomor sesi pertama dan terakhir di blok, inklusif. */
	first: number;
	last: number;
}

/** Membagi `count` sesi (bernomor 1..count) menjadi blok berukuran `size`. */
export function sessionBlocks(count: number, size = SESSION_BLOCK_SIZE): SessionBlock[] {
	const blocks: SessionBlock[] = [];
	for (let first = 1; first <= count; first += size) {
		blocks.push({ first, last: Math.min(first + size - 1, count) });
	}
	return blocks;
}

/** Indeks blok yang memuat sesi `number`; 0 bila di luar jangkauan. */
export function blockIndexOf(number: number, count: number, size = SESSION_BLOCK_SIZE): number {
	if (number < 1 || number > count) return 0;
	return Math.floor((number - 1) / size);
}

export interface LocatedCollection {
	collection: PracticeSessionCollection;
	/** Nama sumber data, mis. `Lichess`. */
	sourceName: string;
	/** Nama grup dan grup anaknya, dari akar, mis. `['Endgame', 'Benteng']`. */
	groupNames: string[];
}

/** Mencari koleksi di katalog beserta nama sumber dan jalur nama grupnya. */
export function locateCollection(
	catalog: PracticeSessionCatalog,
	ref: CollectionRef
): LocatedCollection | null {
	const collection = catalog.collections.find((c) => c.collection === ref.collection);
	if (!collection) return null;
	const groupNames: string[] = [];
	let level: PuzzleGroup[] = catalog.groups ?? [];
	for (const slug of (collection.group ?? '').split('.').filter(Boolean)) {
		const group = level.find((g) => g.slug === slug);
		groupNames.push(group?.name ?? humanizeSlug(slug));
		level = group?.children ?? [];
	}
	return { collection, sourceName: catalog.source.name, groupNames };
}

/** Huruf kecil tanpa diakritik, agar "Grünfeld" cocok dengan "grunfeld". */
const normalize = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim();

/**
 * Menyaring pohon katalog hasil `groupSessionCatalog` menurut nama koleksi. Grup tanpa koleksi
 * yang cocok dibuang, dan jumlah serta status aktif grup dihitung ulang. Query kosong mengembalikan
 * `groups` apa adanya.
 */
export function filterSessionCatalog(
	groups: SessionGroupNode[],
	query: string
): SessionGroupNode[] {
	const needle = normalize(query);
	if (needle === '') return groups;
	const matches = (collection: PracticeSessionCollection) =>
		normalize(collection.name).includes(needle);

	function filterGroups(groups: SessionGroupNode[]): SessionGroupNode[] {
		return groups.flatMap((group) => {
			const collections = group.collections.filter(matches);
			const children = filterGroups(group.children);
			const all = [...collections, ...children.flatMap(collectionsOf)];
			if (all.length === 0) return [];
			return [
				{
					...group,
					collections,
					children,
					collectionCount: all.length,
					sessionCount: all.reduce((sum, c) => sum + c.sessions.length, 0),
					active: all.some((c) => c.active)
				}
			];
		});
	}

	return filterGroups(groups);
}

function collectionsOf(group: SessionGroupNode): PracticeSessionCollection[] {
	return [...group.collections, ...group.children.flatMap(collectionsOf)];
}
