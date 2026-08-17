/**
 * Headless check that the sign and encrypt paths in src/seed.ts actually work.
 *
 * Builds a real WebCrypto session key (the same kind the vault delegates to)
 * and runs every crypto function the example exposes.
 *
 *   npx tsx scripts/verify-crypto.ts
 */

import * as blobs from '@seed-hypermedia/client/blobs'
import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import * as seed from '../src/seed'

let failures = 0
function check(label: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label}${detail ? ` — ${detail}` : ''}`)
}

/** Stand in for what auth.getSession() returns after a real sign-in. */
async function makeSession(): Promise<StoredSession> {
  const keyPair = (await crypto.subtle.generateKey('Ed25519' as unknown as AlgorithmIdentifier, false, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
  const publicKeyRaw = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey))
  return {
    keyPair,
    publicKeyRaw,
    principal: blobs.principalToString(blobs.principalFromEd25519(publicKeyRaw)),
    vaultUrl: `${seed.DEFAULT_VAULT_URL}/delegate`,
    createdAt: Date.now(),
  }
}

const session = await makeSession()
const other = await makeSession()

console.log('\nSigning')
const message = 'Hello from a third-party site.'
const signature = await seed.signMessage(session, message)
check('signature is 64 bytes', signature.length === 64, String(signature.length))
check('signature verifies', await seed.verifyMessage(session, message, signature))
check('rejects a modified message', !(await seed.verifyMessage(session, `${message}!`, signature)))
check('rejects another key', !(await seed.verifyMessage(other, message, signature)))

const blob = await seed.signBlob(session, 'demo')
check('protocol blob verifies', blob.valid)
check('blob is content-addressed', blob.cid.startsWith('bafyrei'), blob.cid)

console.log('\nEncrypting')
const secret = 'A secret note only this session key can read.'
const ciphertext = await seed.encryptText(session, secret)
check('ciphertext differs from plaintext', !new TextDecoder().decode(ciphertext).includes(secret))
check('round-trips', (await seed.decryptText(session, ciphertext)) === secret)

// Deterministic Ed25519 is what makes the derived key stable across calls.
const again = await seed.encryptText(session, secret)
check('nonce is random per encryption', seed.toBase64(again) !== seed.toBase64(ciphertext))
check('both ciphertexts decrypt', (await seed.decryptText(session, again)) === secret)

let wrongKeyRejected = false
try {
  await seed.decryptText(other, ciphertext)
} catch {
  wrongKeyRejected = true
}
check('a different session cannot decrypt', wrongKeyRejected)

let tamperRejected = false
try {
  const tampered = Uint8Array.from(ciphertext)
  tampered[tampered.length - 1] ^= 0xff
  await seed.decryptText(session, tampered)
} catch {
  tamperRejected = true
}
check('tampered ciphertext is rejected', tamperRejected)

console.log('\nVault default')
check('defaults to hyper.media/vault', seed.DEFAULT_VAULT_URL === 'https://hyper.media/vault')
check('bare origin normalizes', seed.normalizeVaultUrl('hyper.media') === 'https://hyper.media/vault/delegate')
check('mount point normalizes', seed.normalizeVaultUrl('https://hyper.media/vault') === 'https://hyper.media/vault/delegate')
check('local vault normalizes', seed.normalizeVaultUrl('http://localhost:3030') === 'http://localhost:3030/vault/delegate')

console.log(failures === 0 ? '\nAll checks passed.\n' : `\n${failures} check(s) failed\n`)
process.exit(failures === 0 ? 0 : 1)
