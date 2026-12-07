// Aturan tampilan katalog sesi di layar pilih koleksi dan detail koleksi. Fungsi murni, tanpa
// state, agar bisa dites tanpa komponen.

import type {
	PracticeSessionCatalog,
	PracticeSessionCollection,
	PracticeSessionInfo,
	PuzzleGroup,
	SessionGroupNode,
	SessionProviderNode
} from '#lib/api/puzzle.ts';
import { humanizeSlug } from '#lib/api/puzzle.ts';

/** Satu koleksi diidentifikasi oleh slug provider dan slug koleksinya. */
export interface CollectionRef {
	provider: string;
	collection: string;
}

/**
 * Ref koleksi ke nilai query `?k=`, mis. `lichess/alekhine-defense`. Tiap bagian di-encode,
 * sama seperti `formatSessionRef`.
 */
export function formatCollectionRef({ provider, collection }: CollectionRef): string {
	return [provider, collection].map((part) => encodeURIComponent(part)).join('/');
}

/** Kebalikan `formatCollectionRef`; null bila formatnya salah atau decode gagal. */
export function parseCollectionRef(value: string | null): CollectionRef | null {
	const parts = value?.split('/') ?? [];
	if (parts.length !== 2) return null;
	let decoded: string[];
	try {
		decoded = parts.map((part) => decodeURIComponent(part));
	} catch {
		return null;
	}
	if (decoded.some((part) => part.trim() === '')) return null;
	const [provider, collection] = decoded;
	return { provider, collection };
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
	providerName: string;
	/** Nama grup dan grup anaknya, dari akar, mis. `['Endgame', 'Benteng']`. */
	groupNames: string[];
}

/** Mencari koleksi di katalog beserta nama provider dan jalur nama grupnya. */
export function locateCollection(
	catalog: PracticeSessionCatalog,
	ref: CollectionRef
): LocatedCollection | null {
	const collection = catalog.collections.find(
		(c) => c.provider === ref.provider && c.collection === ref.collection
	);
	if (!collection) return null;
	const provider = catalog.providers?.find((p) => p.slug === collection.provider);
	const groupNames: string[] = [];
	let level: PuzzleGroup[] = provider?.groups ?? [];
	for (const slug of (collection.group ?? '').split('.').filter(Boolean)) {
		const group = level.find((g) => g.slug === slug);
		groupNames.push(group?.name ?? humanizeSlug(slug));
		level = group?.children ?? [];
	}
	return {
		collection,
		providerName: provider?.name ?? humanizeSlug(collection.provider),
		groupNames
	};
}

/** Huruf kecil tanpa diakritik, agar "Grünfeld" cocok dengan "grunfeld". */
const normalize = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim();

/**
 * Menyaring pohon katalog hasil `groupSessionCatalog` menurut nama koleksi. Grup dan provider
 * tanpa koleksi yang cocok dibuang, dan jumlah serta status aktif grup dihitung ulang. Query
 * kosong mengembalikan `providers` apa adanya.
 */
export function filterSessionCatalog(
	providers: SessionProviderNode[],
	query: string
): SessionProviderNode[] {
	const needle = normalize(query);
	if (needle === '') return providers;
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

	return providers.flatMap((provider) => {
		const groups = filterGroups(provider.groups);
		return groups.length > 0 ? [{ ...provider, groups }] : [];
	});
}

function collectionsOf(group: SessionGroupNode): PracticeSessionCollection[] {
	return [...group.collections, ...group.children.flatMap(collectionsOf)];
}
