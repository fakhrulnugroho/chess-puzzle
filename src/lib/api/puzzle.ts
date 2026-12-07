// Tipe data puzzle, referensi sesi, dan helper murni untuk katalog latihan.

import { ApiError } from './http.ts';

/** Grup tampilan katalog; hanya untuk pengelompokan, tidak ikut mengidentifikasi apa pun. */
export interface PuzzleGroup {
	slug: string;
	name: string;
	/** Tidak ada bila grup tidak punya anak. Kedalaman paling banyak 2. */
	children?: PuzzleGroup[];
}

export interface PuzzleVariation {
	/** Indeks di `moves` yang digantikan oleh jalur ini. */
	ply: number;
	/** Langkah UCI, mulai dari `ply`. */
	moves: string[];
}

export interface Puzzle {
	/** `lichess:<id puzzle Lichess>`. */
	id: string;
	/** Sisi yang mendapat giliran adalah sisi pemain. */
	fen: string;
	/** UCI; indeks genap = langkah pemain, ganjil = balasan lawan. */
	moves: string[];
	alternatives?: PuzzleVariation[];
	/** 1–5, hanya pada sebagian koleksi. */
	difficulty?: number;
	/** Rating puzzle di Lichess. */
	rating?: number;
}

export interface PracticeSessionInfo {
	/** Mulai dari 1, tanpa loncatan. */
	number: number;
	/** Jumlah puzzle di sesi ini; tidak selalu 50. */
	count: number;
	/** Rating terendah dan tertinggi; tidak ada bila salah satu puzzle tanpa rating. */
	rating_min?: number;
	rating_max?: number;
	/** Jumlah run `completed` sesi ini; run `abandoned` dan `running` tidak dihitung. */
	completed_runs: number;
	/** Sesi ini sedang punya run `running`. */
	active: boolean;
}

export interface PracticeSessionCollection {
	collection: string;
	name: string;
	/** Path slug grup, dipisah `.` untuk grup anak, mis. `endgame.rook`. */
	group: string;
	total: number;
	/** Salah satu sesinya sedang punya run `running`. */
	active: boolean;
	sessions: PracticeSessionInfo[];
}

/** Letak run yang sedang berjalan; `id` sama dengan `practiceApi.getActive()`. */
export interface PracticeSessionActiveRun {
	id: number;
	collection: string;
	number: number;
}

/** Sumber data puzzle, untuk kredit di aplikasi. */
export interface DataSource {
	name: string;
	url: string;
	license: string;
}

export interface PracticeSessionCatalog {
	source: DataSource;
	/** Pohon grup dalam urutan tampil. */
	groups: PuzzleGroup[];
	/** `null` bila tidak ada run yang berjalan. Paling banyak satu sesi yang aktif. */
	active_run: PracticeSessionActiveRun | null;
	collections: PracticeSessionCollection[];
}

export interface SessionPuzzle extends Puzzle {
	/** Slug set asal puzzle di koleksinya. */
	set: string;
}

/**
 * Sesi latihan: puzzle sebuah koleksi dengan isi dan urutan tetap. Namanya berbeda dari
 * `PuzzleSession` di `#lib/chess/puzzle.ts`, yang menilai permainan satu puzzle.
 */
export interface PracticeSession {
	collection: string;
	number: number;
	session_count: number;
	puzzles: SessionPuzzle[];
}

/** Satu sesi latihan diidentifikasi oleh slug koleksi dan nomornya (mulai 1). */
export interface PracticeSessionRef {
	collection: string;
	number: number;
}

export { ApiError, type RequestOptions } from './http.ts';

/**
 * Bagian awal ref di link versi lama (`lichess/<koleksi>/<n>` dan `lichess/<koleksi>`), saat data
 * masih dikelompokkan per sumber. Link lama tetap terbaca; link baru tidak memakainya.
 */
export const LEGACY_REF_PREFIX = 'lichess';

/**
 * Memecah nilai query menjadi `size` bagian yang sudah di-decode, dengan `LEGACY_REF_PREFIX` di
 * depan diabaikan. Null bila jumlah bagian salah, ada bagian kosong, atau decode gagal.
 */
export function decodeRefParts(value: string | null, size: number): string[] | null {
	let parts = value?.split('/') ?? [];
	if (parts.length === size + 1 && parts[0] === LEGACY_REF_PREFIX) parts = parts.slice(1);
	if (parts.length !== size) return null;
	let decoded: string[];
	try {
		decoded = parts.map((part) => decodeURIComponent(part));
	} catch {
		return null;
	}
	return decoded.some((part) => part.trim() === '') ? null : decoded;
}

/**
 * Sesi ref ke nilai query `?sesi=`, mis. `sicilian-defense/12`. Slug di-encode agar slug yang
 * memuat `/` tidak memecah format; slug tanpa karakter khusus menghasilkan string yang sama seperti
 * tanpa encode.
 */
export function formatSessionRef({ collection, number }: PracticeSessionRef): string {
	return `${encodeURIComponent(collection)}/${number}`;
}

/**
 * Kebalikan `formatSessionRef`, juga untuk bentuk lama `lichess/<koleksi>/<n>`. Mengembalikan null
 * bila formatnya salah, decode gagal, atau nomornya bukan bilangan bulat ≥ 1.
 */
export function parseSessionRef(value: string | null): PracticeSessionRef | null {
	const decoded = decodeRefParts(value, 2);
	if (!decoded) return null;
	const [collection, raw] = decoded;
	if (!/^[1-9]\d*$/.test(raw)) return null;
	const number = Number(raw);
	if (!Number.isSafeInteger(number)) return null;
	return { collection, number };
}

/** `mate-in-2` → `Mate in 2`. Dipakai sebagai judul bila nama asli dari katalog tidak dimuat. */
export function humanizeSlug(slug: string): string {
	const text = slug.replace(/-/g, ' ');
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Nama galat data lokal yang berarti "tidak ada" (`DataNotFoundError`, `RunNotFoundError`, dst.). */
const LOCAL_NOT_FOUND = new Set(['DataNotFoundError', 'RunNotFoundError', 'RushRunNotFoundError']);

/**
 * Pesan untuk user. Pesan dari server ditujukan untuk developer, jadi dipetakan dari status. Galat
 * di luar api berasal dari data di perangkat: berkas data puzzle (`fetch` gagal: `TypeError`) atau
 * IndexedDB. Nama kelas galat lokal dicocokkan lewat `name` agar modul ini tidak bergantung pada
 * modul yang mengimpornya.
 */
export function errorMessage(error: unknown, notFound = 'Data tidak ditemukan.'): string {
	if (!(error instanceof ApiError)) {
		if (error instanceof Error && LOCAL_NOT_FOUND.has(error.name)) return notFound;
		if (error instanceof TypeError) {
			return 'Data puzzle belum tersimpan di perangkat. Sambungkan internet lalu coba lagi.';
		}
		return 'Data di perangkat tidak bisa dibaca atau disimpan. Muat ulang aplikasi lalu coba lagi.';
	}
	if (error.status === 0) {
		return 'Tidak bisa terhubung ke server. Periksa koneksi internet lalu coba lagi.';
	}
	if (error.status === 404) return notFound;
	if (error.status >= 500) return 'Server sedang bermasalah. Coba lagi beberapa saat lagi.';
	return 'Permintaan tidak bisa diproses.';
}

/** Satu grup di layar pilih sesi, berisi koleksi langsung dan grup anaknya. */
export interface SessionGroupNode {
	/** Path slug grup, mis. `endgame` atau `endgame.rook`. */
	path: string;
	name: string;
	collections: PracticeSessionCollection[];
	children: SessionGroupNode[];
	/** Jumlah koleksi dan sesi, termasuk yang ada di grup anak. */
	collectionCount: number;
	sessionCount: number;
	/** Grup ini atau grup anaknya berisi koleksi dengan run `running`. */
	active: boolean;
}

/** Nama grup bila slug-nya tidak ada di pohon grup katalog. */
const UNKNOWN_GROUP = 'Lainnya';

/**
 * Menyusun katalog sesi menjadi Grup (→ grup anak) → koleksi. Nama dan urutan grup diambil dari
 * `groups`; urutan koleksi mengikuti `collections`. Koleksi dengan grup yang tidak dikenal tetap
 * tampil dengan nama dari slug, dan grup tanpa koleksi disembunyikan.
 */
export function groupSessionCatalog(sessions: PracticeSessionCatalog): SessionGroupNode[] {
	const groups = new Map<string, SessionGroupNode>();

	function addGroups(list: PuzzleGroup[], parent?: string): SessionGroupNode[] {
		return list.map((group) => {
			const path = parent ? `${parent}.${group.slug}` : group.slug;
			const node: SessionGroupNode = {
				path,
				name: group.name,
				collections: [],
				children: [],
				collectionCount: 0,
				sessionCount: 0,
				active: false
			};
			groups.set(path, node);
			node.children = addGroups(group.children ?? [], path);
			return node;
		});
	}

	const roots = addGroups(sessions.groups ?? []);
	for (const collection of sessions.collections) {
		const path = collection.group ?? '';
		let group = groups.get(path);
		if (!group) {
			const last = path.split('.').pop() ?? '';
			group = {
				path,
				name: last ? humanizeSlug(last) : UNKNOWN_GROUP,
				collections: [],
				children: [],
				collectionCount: 0,
				sessionCount: 0,
				active: false
			};
			groups.set(path, group);
			roots.push(group);
		}
		group.collections.push(collection);
	}

	/** Menghitung total dan status aktif, lalu membuang grup kosong; mengembalikan sisanya. */
	function prune(list: SessionGroupNode[]): SessionGroupNode[] {
		return list.filter((group) => {
			group.children = prune(group.children);
			group.collectionCount =
				group.collections.length +
				group.children.reduce((sum, child) => sum + child.collectionCount, 0);
			group.sessionCount =
				group.collections.reduce((sum, c) => sum + c.sessions.length, 0) +
				group.children.reduce((sum, child) => sum + child.sessionCount, 0);
			group.active =
				group.collections.some((c) => c.active) || group.children.some((child) => child.active);
			return group.collectionCount > 0;
		});
	}

	return prune(roots);
}
