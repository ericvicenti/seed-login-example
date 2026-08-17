/**
 * Encrypting content with your Seed session key.
 *
 * ## Why it works this way
 *
 * The session key delegated by the vault is an **Ed25519 signing key**, created
 * as non-extractable in WebCrypto. That means two things:
 *
 *   - We cannot export it and turn it into an X25519 key for ECDH.
 *   - Seed itself currently ships no public-key encryption primitive — the
 *     `encryption` module in `@seed-hypermedia/client` is symmetric only
 *     (Argon2id for password KDF, XChaCha20-Poly1305 for the cipher).
 *
 * So we derive a symmetric key *from* the signing key. Ed25519 signatures are
 * deterministic (RFC 8032 §5.1.6: the per-message nonce is derived by hashing
 * the private key with the message, not from randomness). Signing one fixed,
 * domain-separated label therefore yields the same 64 bytes every time, and
 * only the holder of that private key can produce them. Running those bytes
 * through HKDF-SHA256 gives a stable 32-byte content key.
 *
 * ## What this does and does not give you
 *
 * ✅ Only this browser, holding this session key, can decrypt the result.
 * ✅ The key material never exists outside WebCrypto until the HKDF step.
 *
 * ❌ It is **not** encryption *to an account*. There is no way today to encrypt
 *    something that any of an account's other devices or sessions can read —
 *    that would need the account key to publish an X25519 encryption key.
 * ❌ It is scoped to one site, one browser, one session. Signing out, clearing
 *    site data, or signing in from another device produces a different key and
 *    the old ciphertext becomes unreadable.
 *
 * Treat it as "encrypt notes to myself on this device", not as messaging.
 */

import * as auth from '@seed-hypermedia/client/auth'
import * as encryption from '@seed-hypermedia/client/encryption'
import type {StoredSession} from '@seed-hypermedia/client/hmauth'

/**
 * Domain separation label. Signing this exact string is what produces the key,
 * so changing it rotates every key derived from it and orphans old ciphertext.
 */
const KEY_DERIVATION_LABEL = 'seed-login-example/content-encryption/v1'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/**
 * Derive a stable 32-byte symmetric key from the session's signing key.
 *
 * Relies on Ed25519 signature determinism, so the same session always yields
 * the same key without ever storing it.
 */
export async function deriveContentKey(session: StoredSession): Promise<Uint8Array> {
  const signature = await auth.signWithSession(session, encoder.encode(KEY_DERIVATION_LABEL))

  const ikm = await crypto.subtle.importKey('raw', signature as BufferSource, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: encoder.encode(KEY_DERIVATION_LABEL),
    },
    ikm,
    256,
  )
  return new Uint8Array(bits)
}

/** Encrypt UTF-8 text. Output is XChaCha20-Poly1305 with the nonce prepended. */
export async function encryptText(session: StoredSession, plaintext: string): Promise<Uint8Array> {
  const key = await deriveContentKey(session)
  return encryption.encrypt(encoder.encode(plaintext), key)
}

/** Decrypt bytes produced by {@link encryptText}. Throws if the key or data is wrong. */
export async function decryptText(session: StoredSession, ciphertext: Uint8Array): Promise<string> {
  const key = await deriveContentKey(session)
  return decoder.decode(await encryption.decrypt(ciphertext, key))
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value.trim())
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}
