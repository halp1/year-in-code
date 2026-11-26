/**
 * AES-256-GCM sealing for GitHub tokens at rest. The context string (user id
 * and field) is bound as additional data, so a sealed value copied into
 * another row or column fails to open.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const VERSION = 'v1';

export function seal(key: Buffer, plaintext: string, context: string): string {
	if (key.length !== 32) throw new Error('token key must be 32 bytes');
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', key, iv);
	cipher.setAAD(Buffer.from(context));
	const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
	return `${VERSION}.${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64url')}`;
}

export function open(key: Buffer, sealed: string, context: string): string {
	const [version, body] = sealed.split('.');
	if (version !== VERSION || !body) throw new Error('unrecognised sealed value');
	const raw = Buffer.from(body, 'base64url');
	if (raw.length < 28) throw new Error('sealed value too short');
	const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
	decipher.setAAD(Buffer.from(context));
	decipher.setAuthTag(raw.subarray(12, 28));
	return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

export function sha256Hex(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
	return randomBytes(bytes).toString('base64url');
}

/** Constant-time string compare that tolerates different lengths. */
export function safeEqual(a: string, b: string): boolean {
	const ha = createHmac('sha256', 'cmp').update(a).digest();
	const hb = createHmac('sha256', 'cmp').update(b).digest();
	return timingSafeEqual(ha, hb) && a.length === b.length;
}
