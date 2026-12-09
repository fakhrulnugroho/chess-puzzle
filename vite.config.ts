import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { withPwa } from '@vite-pwa/sveltekit';

// Warna latar dan status bar saat aplikasi dibuka dari home screen. Samakan dengan
// --color-surface pada mode gelap di src/routes/layout.css.
const APP_BACKGROUND = '#09090b';

export default defineConfig({
	plugins: [
		tailwindcss(),
		// withPwa menjalankan sveltekit() sendiri sekaligus membuat manifest dan service worker.
		withPwa(
			{
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				adapter: adapter()
			},
			{
				registerType: 'prompt',
				// Service worker didaftarkan dari src/lib/components/ReloadPrompt.svelte.
				injectRegister: false,
				// Base Vite dari SvelteKit relatif (`./`), sehingga sw.js didaftarkan relatif terhadap
				// halaman dan 404 di rute bertingkat seperti /puzzle/latihan. Aplikasi selalu di root.
				base: '/',
				// Berkas data yang di-precache (rush.json) sekitar 1,3 MB; batas dinaikkan dari 2 MB
				// bawaan Workbox untuk memberi ruang rebuild data. Berkas yang melewatinya membuat build
				// gagal, bukan dilewati diam-diam.
				maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
				generateSW: {
					// Pola client/** default ditambah .ogg agar suara (static/sounds) ikut precache dan
					// berbunyi saat offline. Pola prerendered/** tetap ditambahkan @vite-pwa/sveltekit.
					// Dari data puzzle (static/data, dibuat `yarn build-data`) hanya berkas di akar folder
					// yang di-precache: katalog dan pool Puzzle Rush. Berkas band (data/bands/) diunduh
					// per band lalu disimpan sendiri di Cache API (src/lib/data/bands.ts).
					globPatterns: [
						'client/**/*.{js,css,ico,png,svg,webp,webmanifest,ogg}',
						'client/data/*.json'
					],
					// Halaman prerender tidak berbeda per query (mis. /puzzle/latihan?sesi=…), jadi query
					// diabaikan saat mencocokkan precache. Tanpa ini navigasinya jatuh ke fallback beranda.
					ignoreURLParametersMatching: [/.*/],
					// Runtime onnxruntime (±15 MB) melewati batas precache, jadi disimpan saat pertama
					// diunduh. Namanya ber-hash, sehingga versi lama cukup digeser oleh maxEntries.
					// Stockfish (±1,8 MB, src/lib/engine/worker.ts) punya cache sendiri dan harus didaftarkan
					// lebih dulu: aturan onnxruntime mencocokkan semua .wasm lain dan bisa menggusurnya.
					runtimeCaching: [
						{
							urlPattern: ({ url }) =>
								url.pathname.endsWith('.wasm') && url.pathname.includes('stockfish'),
							handler: 'CacheFirst',
							options: { cacheName: 'stockfish-wasm', expiration: { maxEntries: 1 } }
						},
						{
							urlPattern: ({ url }) =>
								url.pathname.endsWith('.wasm') && !url.pathname.includes('stockfish'),
							handler: 'CacheFirst',
							options: { cacheName: 'ort-wasm', expiration: { maxEntries: 2 } }
						}
					]
				},
				manifest: {
					id: '/',
					name: 'Skaq+',
					short_name: 'Skaq+',
					description: 'Latihan taktik dan tanding catur.',
					lang: 'id',
					start_url: '/',
					scope: '/',
					display: 'standalone',
					orientation: 'portrait',
					theme_color: APP_BACKGROUND,
					background_color: APP_BACKGROUND,
					icons: [
						{ src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
						{ src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
						{ src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
						{
							src: 'maskable-icon-512x512.png',
							sizes: '512x512',
							type: 'image/png',
							purpose: 'maskable'
						}
					]
				}
			}
		)
	],
	// Worker Maia (src/lib/maia/maia.worker.ts) memuat onnxruntime-web sebagai ES module.
	worker: { format: 'es' },
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
