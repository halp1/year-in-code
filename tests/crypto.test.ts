import { randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';
import { open, seal } from '../src/lib/server/crypto.ts';

test('sealed tokens round trip and reject tampering, wrong keys and moved values', () => {
	const key = randomBytes(32);
	const sealed = seal(key, 'ghu_secret', 'access:42');
	expect(sealed).not.toContain('ghu_secret');
	expect(open(key, sealed, 'access:42')).toBe('ghu_secret');

	const raw = Buffer.from(sealed.slice(3), 'base64url');
	raw[raw.length - 1] ^= 1;
	const tampered = `v1.${raw.toString('base64url')}`;

	expect(() => open(key, tampered, 'access:42')).toThrow();
	expect(() => open(randomBytes(32), sealed, 'access:42')).toThrow();
	expect(() => open(key, sealed, 'access:43')).toThrow();
	expect(() => open(key, sealed, 'refresh:42')).toThrow();
});
