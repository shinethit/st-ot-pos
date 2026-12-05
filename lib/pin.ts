// Staff PIN key derivation (v2.5, section 3.6). PBKDF2-HMAC-SHA-256,
// 100,000 iterations, 16-byte random salt, base64 salt+hash. The PIN
// itself is never stored. Verification compares full byte arrays with
// no early exit. The ONLY place crypto.subtle PBKDF2 is used; the old
// unsalted SHA-256 helper is deleted with the local PIN login.
export const PIN_KDF = 'pbkdf2-sha256';
export const PIN_ITERATIONS = 100000;
export const PIN_SALT_BYTES = 16;

function b64Encode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function b64Decode(s: string): Uint8Array {
  const binary = atob(s);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function newPinSalt(): string {
  const salt = new Uint8Array(PIN_SALT_BYTES);
  crypto.getRandomValues(salt);
  return b64Encode(salt);
}

export async function derivePinHash(pin: string, saltB64: string): Promise<string> {
  const salt = b64Decode(saltB64);
  const keyMaterial = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PIN_ITERATIONS, hash: 'SHA-256' },
    keyMaterial, 256
  );
  return b64Encode(new Uint8Array(bits));
}

export async function verifyPin(
  pin: string,
  saltB64: string | undefined,
  hashB64: string | undefined
): Promise<boolean> {
  if (!saltB64 || !hashB64) return false;
  let candidate: string;
  try {
    candidate = await derivePinHash(pin, saltB64);
  } catch {
    return false;
  }
  const a = b64Decode(candidate);
  const b = b64Decode(hashB64);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Deterministic staff doc id: the same username on any device maps to
// the same document, so a duplicate username is a refusal, not a fork.
export function staffDocId(username: string): string {
  return 'staff_' + encodeURIComponent(username.trim().toLowerCase());
}
