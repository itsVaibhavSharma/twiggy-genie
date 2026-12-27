import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** 256 bits of randomness, URL-safe. Used for every bearer secret in the system. */
export function randomToken(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString('base64url')}`;
}

const ID_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';

/** Short id that is easy to read aloud: no 0/o, 1/l/i. 12 characters is about 59 bits. */
export function readableId(prefix: string, length = 12): string {
  let id = '';
  while (id.length < length) {
    for (const byte of randomBytes(length)) {
      // Rejection sampling keeps the distribution uniform.
      if (byte < 248 && id.length < length) id += ID_ALPHABET[byte % ID_ALPHABET.length];
    }
  }
  return `${prefix}_${id}`;
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function sha256Base64Url(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
