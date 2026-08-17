import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import {useState} from 'react'
import * as seed from '../seed'

/** Step 3: encrypt content with a key derived from the delegated key. */
export function EncryptPanel({session}: {session: StoredSession}) {
  const [plaintext, setPlaintext] = useState('A secret note only this session key can read.')
  const [ciphertext, setCiphertext] = useState('')
  const [decrypted, setDecrypted] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleEncrypt() {
    setError(null)
    setDecrypted(null)
    const bytes = await seed.encryptText(session, plaintext)
    setCiphertext(seed.toBase64(bytes))
  }

  async function handleDecrypt() {
    setError(null)
    try {
      setDecrypted(await seed.decryptText(session, seed.fromBase64(ciphertext)))
    } catch {
      setDecrypted(null)
      // Any tampering fails the AEAD tag rather than returning wrong plaintext.
      setError('Could not decrypt — the ciphertext was modified, or it came from a different key.')
    }
  }

  return (
    <div className="card">
      <h2>Encrypt content</h2>
      <p className="muted">
        XChaCha20-Poly1305, with the key derived from the signing key. Ed25519 signatures are deterministic, so signing
        one fixed label always yields the same bytes — HKDF turns those into a stable encryption key.
      </p>

      <label className="field">
        <span>Plaintext</span>
        <textarea rows={3} value={plaintext} onChange={(event) => setPlaintext(event.target.value)} />
      </label>

      <div className="row">
        <button className="primary" onClick={handleEncrypt} disabled={!plaintext}>
          Encrypt
        </button>
        <button onClick={handleDecrypt} disabled={!ciphertext}>
          Decrypt
        </button>
      </div>

      {ciphertext ? (
        <label className="field">
          <span>Ciphertext (base64)</span>
          <textarea
            rows={3}
            className="mono"
            value={ciphertext}
            onChange={(event) => setCiphertext(event.target.value)}
          />
          <small className="muted">Nonce prepended to the output. Edit a character to watch decryption fail.</small>
        </label>
      ) : null}

      {decrypted !== null ? (
        <div className="result">
          <div className="result-head">
            <strong>Decrypted</strong>
            <span className={decrypted === plaintext ? 'badge ok' : 'badge bad'}>
              {decrypted === plaintext ? 'matches original' : 'differs'}
            </span>
          </div>
          <code className="block wrap">{decrypted}</code>
        </div>
      ) : null}

      {error ? <p className="warn small">{error}</p> : null}

      <div className="callout">
        <strong>What this key covers</strong>
        <p>
          This encrypts to <em>this session key</em> — this site, this browser. Your other devices hold different keys
          and can't read it, and signing out discards it for good. Seed has no public-key encryption yet, so encrypting
          to an <em>account</em> isn't possible today.
        </p>
      </div>
    </div>
  )
}
