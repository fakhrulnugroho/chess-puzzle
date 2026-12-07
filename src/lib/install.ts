// Logika murni untuk UI install ke layar utama. State-nya ada di install.svelte.ts.

/** Kunci localStorage: kartu ajakan install di Beranda sudah ditutup pengguna. */
export const INSTALL_DISMISSED_KEY = 'chess-coach:install-card-dismissed';

/**
 * `ios`: install hanya lewat menu Bagikan, tanpa API yang bisa dipicu dari kode.
 * `other`: install lewat tawaran browser bila ada (Chromium), selain itu tidak didukung.
 */
export type InstallPlatform = 'ios' | 'other';

/**
 * Menentukan platform install dari data navigator. iPadOS 13+ mengaku sebagai Mac, jadi
 * dibedakan dari Mac sungguhan lewat layar sentuh.
 */
export function detectInstallPlatform(
	userAgent: string,
	platform: string,
	maxTouchPoints: number
): InstallPlatform {
	if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
	if (platform === 'MacIntel' && maxTouchPoints > 1) return 'ios';
	return 'other';
}
