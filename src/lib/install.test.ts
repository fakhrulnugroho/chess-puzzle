import { describe, expect, it } from 'vitest';
import { detectInstallPlatform } from './install';

const IPHONE =
	'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPAD_LAMA =
	'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1';
const MAC =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID_CHROME =
	'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

describe('detectInstallPlatform', () => {
	it('mengenali iPhone dan iPad lama dari user agent', () => {
		expect(detectInstallPlatform(IPHONE, 'iPhone', 5)).toBe('ios');
		expect(detectInstallPlatform(IPAD_LAMA, 'iPad', 5)).toBe('ios');
	});

	it('mengenali iPadOS yang mengaku sebagai Mac lewat layar sentuh', () => {
		expect(detectInstallPlatform(MAC, 'MacIntel', 5)).toBe('ios');
	});

	it('tidak menganggap Mac tanpa layar sentuh sebagai iOS', () => {
		expect(detectInstallPlatform(MAC, 'MacIntel', 0)).toBe('other');
	});

	it('menganggap Android dan desktop non-Apple sebagai platform lain', () => {
		expect(detectInstallPlatform(ANDROID_CHROME, 'Linux armv81', 5)).toBe('other');
		expect(detectInstallPlatform(FIREFOX, 'Linux x86_64', 0)).toBe('other');
	});
});
