import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Ikon PWA dibuat dari static/icon.svg. Jalankan `yarn generate-pwa-assets` setiap kali
// berkas sumber itu berubah; hasilnya ditulis ke static/ dan ikut di-commit.
export default defineConfig({
	headLinkOptions: { preset: '2023' },
	preset: {
		...minimal2023Preset,
		maskable: {
			...minimal2023Preset.maskable,
			resizeOptions: { background: '#18181b' }
		},
		apple: {
			...minimal2023Preset.apple,
			resizeOptions: { background: '#18181b' }
		}
	},
	images: ['static/icon.svg']
});
