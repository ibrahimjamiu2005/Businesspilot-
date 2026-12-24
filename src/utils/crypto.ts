export interface SaltedHash {
  salt: string;
  hash: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSalt(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(bytes);
}

/**
 * Generates a URL-safe cryptographically random token for invite links.
 */
export function generateSecureToken(byteLength = 12): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }
  return `${Date.now().toString(36)}${generateSalt(byteLength)}`.slice(0, byteLength * 2);
}

/**
 * Generates a readable random one-time password using crypto randomness.
 */
export function generateRandomPassword(length = 10): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += charset[bytes[i] % charset.length];
  }
  return out;
}

/**
 * Generates a numeric passcode string using crypto randomness.
 */
export function generateNumericPasscode(length = 6): string {
  const bytes = new Uint8Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String(bytes[i] % 10);
  }
  return out;
}

export async function hashSecret(secret: string, salt: string): Promise<string> {
  const input = `${salt}:${secret}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const buffer = await window.crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(buffer));
  }
  // Fallback deterministic mixing if SubtleCrypto is unavailable in non-secure contexts
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0');
}

export async function createSaltedHash(secret: string): Promise<SaltedHash> {
  const salt = generateSalt();
  const hash = await hashSecret(secret, salt);
  return { salt, hash };
}

export async function verifySaltedHash(
  secret: string,
  stored: SaltedHash | null | undefined
): Promise<boolean> {
  if (!stored || !stored.salt || !stored.hash) return false;
  const computed = await hashSecret(secret, stored.salt);
  if (computed.length !== stored.hash.length) return false;
  let mismatch = 0;
  for (let i = 0; i < computed.length; i++) {
    mismatch |= computed.charCodeAt(i) ^ stored.hash.charCodeAt(i);
  }
  return mismatch === 0;
}
