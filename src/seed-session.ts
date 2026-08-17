/**
 * App-level glue around `@seed-hypermedia/client/auth`.
 *
 * The client package owns the protocol and the session key. This module only
 * remembers which vault we are talking to, and caches the public facts we got
 * back from it (account principal, capability, profile) so the UI can render
 * a signed-in state across reloads.
 */

import * as auth from '@seed-hypermedia/client/auth'
import * as blobs from '@seed-hypermedia/client/blobs'

/** Public Seed vault. Users can point this at a self-hosted vault instead. */
export const DEFAULT_VAULT_ORIGIN = 'https://hyper.media'

const VAULT_URL_KEY = 'seed-example.vault-url'
const ACCOUNT_KEY = 'seed-example.account'

/**
 * Accept whatever the user typed and turn it into a delegation endpoint.
 *
 * A vault is conventionally mounted at `/vault` on its origin, with the
 * delegation route at `/vault/delegate`, so a bare origin is the common case.
 */
export function normalizeVaultUrl(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) return `${DEFAULT_VAULT_ORIGIN}/vault/delegate`

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  const url = new URL(withScheme)
  url.search = ''
  url.hash = ''

  const path = url.pathname.replace(/\/+$/, '')
  if (path === '' || path === '/') url.pathname = '/vault/delegate'
  else if (path.endsWith('/delegate')) url.pathname = path
  else url.pathname = `${path}/delegate`

  return url.toString()
}

/** The vault the user last chose, or the public default. */
export function getVaultUrl(): string {
  return localStorage.getItem(VAULT_URL_KEY) ?? `${DEFAULT_VAULT_ORIGIN}/vault/delegate`
}

export function setVaultUrl(url: string): void {
  localStorage.setItem(VAULT_URL_KEY, url)
}

/** A deep link to the account's settings page on its own vault. */
export function accountSettingsUrl(vaultUrl: string, accountPrincipal: string): string {
  const url = new URL(vaultUrl)
  url.pathname = url.pathname.replace(/\/delegate\/?$/, '')
  url.hash = `#/a/${accountPrincipal}`
  return url.toString()
}

/**
 * The non-secret half of a signed-in session. The signing key itself stays in
 * IndexedDB as a non-extractable CryptoKey, managed by the client package.
 */
export interface StoredAccount {
  accountPrincipal: string
  vaultUrl: string
  capabilityCid: string
  /** DAG-CBOR bytes of the capability, base64 for JSON storage. */
  capabilityData: string
  name?: string
  avatar?: string
  notifyServerUrl?: string
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function getStoredAccount(): StoredAccount | null {
  const raw = localStorage.getItem(ACCOUNT_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredAccount
  } catch {
    localStorage.removeItem(ACCOUNT_KEY)
    return null
  }
}

export function setStoredAccount(account: StoredAccount): void {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account))
}

export function clearStoredAccount(): void {
  localStorage.removeItem(ACCOUNT_KEY)
}

export function capabilityBytes(account: StoredAccount): Uint8Array {
  return fromBase64(account.capabilityData)
}

/**
 * Send the user to their vault to authorize this site.
 *
 * The vault only ever sees our session key's *public* principal; the account's
 * private key never leaves it.
 */
export async function signIn(opts: {vaultUrl: string; email?: string}): Promise<void> {
  setVaultUrl(opts.vaultUrl)

  const authUrl = await auth.startAuth({
    vaultUrl: opts.vaultUrl,
    clientId: window.location.origin,
    redirectUri: `${window.location.origin}/`,
    email: opts.email || undefined,
    siteName: 'Seed Login Example',
  })

  // Must be a full navigation — the flow is redirect-based, not iframe-based.
  window.location.href = authUrl
}

/**
 * Consume a delegation result if the current URL carries one.
 *
 * Safe to call on every page load; returns null when there is nothing to do.
 */
export async function completeSignIn(): Promise<StoredAccount | null> {
  const vaultUrl = getVaultUrl()
  const result = await auth.handleCallback({vaultUrl})
  if (!result) return null

  const account: StoredAccount = {
    accountPrincipal: result.accountPrincipal,
    vaultUrl,
    capabilityCid: result.capability.cid.toString(),
    capabilityData: toBase64(result.capability.data),
    name: result.profile?.decoded.name,
    avatar: result.profile?.decoded.avatar,
    notifyServerUrl: result.notifyServerUrl,
  }
  setStoredAccount(account)

  // Strip the callback params so a reload doesn't try to replay them.
  window.history.replaceState({}, '', window.location.pathname)
  return account
}

/** Whether a usable signing session still exists for this account. */
export async function getSession(account: StoredAccount) {
  return auth.getSession(account.vaultUrl)
}

export async function signOut(account: StoredAccount): Promise<void> {
  await auth.clearSession(account.vaultUrl)
  clearStoredAccount()
}

/** Shorten a principal for display: `z6Mkabc…xyz`. */
export function shortPrincipal(principal: string): string {
  if (principal.length <= 16) return principal
  return `${principal.slice(0, 10)}…${principal.slice(-6)}`
}

export {blobs}
