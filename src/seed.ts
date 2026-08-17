/**
 * Everything this example does with Seed lives in this one file.
 *
 * Three capabilities, in order:
 *   1. Sign in  — redirect to a vault, come back with a delegated key
 *   2. Sign     — prove content came from the signed-in account
 *   3. Encrypt  — protect content with a key only this session can derive
 *
 * The only dependency is `@seed-hypermedia/client`.
 */

import * as auth from '@seed-hypermedia/client/auth'
import * as blobs from '@seed-hypermedia/client/blobs'
import * as encryption from '@seed-hypermedia/client/encryption'
import type {StoredSession} from '@seed-hypermedia/client/hmauth'

/**
 * The public Seed vault. Nothing needs to run locally to use this example —
 * sign-in goes to hyper.media unless the user picks a different vault.
 */
export const DEFAULT_VAULT_URL = 'https://hyper.media/vault'

const VAULT_KEY = 'seed-example.vault'
const ACCOUNT_KEY = 'seed-example.account'

// ---------------------------------------------------------------------------
// 1. Signing in
// ---------------------------------------------------------------------------

/**
 * Public facts about the signed-in user. None of this is secret.
 *
 * The actual signing key is a non-extractable `CryptoKey` that the client
 * library keeps in IndexedDB. It never appears here, and JavaScript cannot
 * read its private half — not even ours.
 */
export interface Account {
  /** The user's Seed account, e.g. `z6Mk…`. */
  principal: string
  /** Which vault issued the delegation. */
  vaultUrl: string
  /** CID of the Capability blob delegating to our session key. */
  capabilityCid: string
  name?: string
  avatar?: string
}

/**
 * Send the user to their vault to approve this site.
 *
 * We hand the vault only the *public* half of a key we just generated. The
 * vault authenticates the user, asks for consent, and signs a Capability
 * granting that key the `AGENT` role. The account's private key stays put.
 */
export async function signIn(vaultUrl: string, email?: string): Promise<void> {
  localStorage.setItem(VAULT_KEY, vaultUrl)

  const url = await auth.startAuth({
    vaultUrl,
    clientId: window.location.origin,
    redirectUri: `${window.location.origin}/`,
    email: email || undefined,
    siteName: 'Seed Login Example',
  })

  // A full page navigation — this flow deliberately cannot run in an iframe.
  window.location.href = url
}

/**
 * Finish a sign-in if the vault just redirected back to us.
 *
 * Call this on every page load. It returns null when the URL carries no
 * delegation result, so there's no need to check first.
 *
 * `handleCallback` does the security-critical work: it confirms the `state`
 * matches, recomputes each blob's CID to detect tampering, verifies the
 * signatures, and checks the capability really delegates to *our* key.
 */
export async function completeSignIn(): Promise<Account | null> {
  const vaultUrl = getVaultUrl()
  const result = await auth.handleCallback({vaultUrl})
  if (!result) return null

  const account: Account = {
    principal: result.accountPrincipal,
    vaultUrl,
    capabilityCid: result.capability.cid.toString(),
    name: result.profile?.decoded.name,
    avatar: result.profile?.decoded.avatar,
  }
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account))

  // Drop the callback params so a refresh doesn't try to replay them.
  window.history.replaceState({}, '', window.location.pathname)
  return account
}

/** The signing key for a signed-in account, or null if it's gone. */
export function loadSession(account: Account): Promise<StoredSession | null> {
  return auth.getSession(account.vaultUrl)
}

export async function signOut(account: Account): Promise<void> {
  await auth.clearSession(account.vaultUrl)
  localStorage.removeItem(ACCOUNT_KEY)
}

// ---------------------------------------------------------------------------
// 2. Signing content
// ---------------------------------------------------------------------------

/**
 * Sign raw bytes with the delegated key.
 *
 * This is local and instant — the vault is never contacted again after
 * sign-in. Anyone can verify the result against the session's public key.
 */
export function signMessage(session: StoredSession, message: string): Promise<Uint8Array> {
  return auth.signWithSession(session, new TextEncoder().encode(message))
}

/** Check a signature from {@link signMessage} against the session's public key. */
export function verifyMessage(session: StoredSession, message: string, signature: Uint8Array): Promise<boolean> {
  return crypto.subtle.verify(
    'Ed25519' as unknown as AlgorithmIdentifier,
    session.keyPair.publicKey,
    signature as BufferSource,
    new TextEncoder().encode(message) as BufferSource,
  )
}

/**
 * Build a real Seed protocol blob, signed by the delegated key.
 *
 * This is the same DAG-CBOR format the network stores, addressed by a SHA-256
 * CID. Swap `createCapability` for `createComment` from the client package and
 * you're publishing comments as the signed-in user.
 */
export async function signBlob(session: StoredSession, label: string) {
  // A Signer is just a principal plus a sign function.
  const signer: blobs.Signer = {
    principal: blobs.principalFromString(session.principal),
    sign: (data) => auth.signWithSession(session, data),
  }

  const blob = await blobs.createCapability(signer, signer.principal, 'AGENT', Date.now(), {label})
  return {
    cid: blob.cid.toString(),
    size: blob.data.length,
    valid: blobs.verify(blob.decoded),
  }
}

// ---------------------------------------------------------------------------
// 3. Encrypting content
// ---------------------------------------------------------------------------

/**
 * Label whose signature becomes the encryption key. Changing it rotates every
 * derived key and makes existing ciphertext unreadable.
 */
const ENCRYPTION_LABEL = 'seed-login-example/content-encryption/v1'

/**
 * Derive a symmetric key from the signing key.
 *
 * The delegated key can only sign, and it can't be exported — so we can't do
 * Diffie-Hellman with it. But Ed25519 signatures are deterministic (RFC 8032:
 * the nonce comes from hashing the private key with the message, not from
 * randomness), so signing one fixed label always returns the same 64 bytes,
 * and only the key holder can produce them. HKDF turns that into a 32-byte key.
 *
 * The key is derived on demand and never stored.
 */
async function deriveKey(session: StoredSession): Promise<Uint8Array> {
  const signature = await auth.signWithSession(session, new TextEncoder().encode(ENCRYPTION_LABEL))

  const material = await crypto.subtle.importKey('raw', signature as BufferSource, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    {name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode(ENCRYPTION_LABEL)},
    material,
    256,
  )
  return new Uint8Array(bits)
}

/** Encrypt text with XChaCha20-Poly1305. The nonce is prepended to the output. */
export async function encryptText(session: StoredSession, text: string): Promise<Uint8Array> {
  return encryption.encrypt(new TextEncoder().encode(text), await deriveKey(session))
}

/** Decrypt what {@link encryptText} produced. Throws if the data was altered. */
export async function decryptText(session: StoredSession, data: Uint8Array): Promise<string> {
  return new TextDecoder().decode(await encryption.decrypt(data, await deriveKey(session)))
}

// ---------------------------------------------------------------------------
// Vault selection
// ---------------------------------------------------------------------------

/**
 * Turn whatever the user typed into a delegation endpoint.
 *
 * Vaults live at `/vault` on their origin, with delegation at
 * `/vault/delegate`. So `hyper.media`, `https://hyper.media/vault`, and the
 * full endpoint all resolve to the same place.
 */
export function normalizeVaultUrl(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) return `${DEFAULT_VAULT_URL}/delegate`

  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
  url.search = ''
  url.hash = ''

  const path = url.pathname.replace(/\/+$/, '')
  if (!path) url.pathname = '/vault/delegate'
  else if (path.endsWith('/delegate')) url.pathname = path
  else url.pathname = `${path}/delegate`

  return url.toString()
}

/** The vault we're currently signed in to, or the public default. */
export function getVaultUrl(): string {
  return localStorage.getItem(VAULT_KEY) ?? `${DEFAULT_VAULT_URL}/delegate`
}

export function getStoredAccount(): Account | null {
  const raw = localStorage.getItem(ACCOUNT_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as Account
  } catch {
    localStorage.removeItem(ACCOUNT_KEY)
    return null
  }
}

export function clearStoredAccount(): void {
  localStorage.removeItem(ACCOUNT_KEY)
}

/** Link to the account's settings page on its own vault. */
export function accountSettingsUrl(account: Account): string {
  const url = new URL(account.vaultUrl)
  url.pathname = url.pathname.replace(/\/delegate\/?$/, '')
  url.hash = `#/a/${account.principal}`
  return url.toString()
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
}

export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text.trim()), (char) => char.charCodeAt(0))
}

/** Shorten a long principal for display: `z6Mkabc…uvwxyz`. */
export function shorten(principal: string): string {
  return principal.length <= 16 ? principal : `${principal.slice(0, 10)}…${principal.slice(-6)}`
}
