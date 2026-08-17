import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import {useState} from 'react'
import {base64ToBytes, bytesToBase64, decryptText, encryptText} from '../seed-crypto'

export function EncryptPanel({session}: {session: StoredSession}) {
  const [plaintext, setPlaintext] = useState('A secret note only this session key can read.')
  const [ciphertext, setCiphertext] = useState('')
  const [roundTrip, setRoundTrip] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleEncrypt() {
    setBusy(true)
    setError(null)
    setRoundTrip(null)
    try {
      const encrypted = await encryptText(session, plaintext)
      setCiphertext(bytesToBase64(encrypted))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleDecrypt() {
    setBusy(true)
    setError(null)
    try {
      setRoundTrip(await decryptText(session, base64ToBytes(ciphertext)))
    } catch (err) {
      setRoundTrip(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <h2>Encrypt content</h2>
      <p className="muted">
        XChaCha20-Poly1305 with a key derived from the session key. Because Ed25519 signatures are deterministic, signing
        one fixed label always yields the same bytes, which HKDF turns into a stable content key.
      </p>

      <label className="field">
        <span>Plaintext</span>
        <textarea rows={3} value={plaintext} onChange={(event) => setPlaintext(event.target.value)} />
      </label>

      <div className="row">
        <button className="primary" onClick={handleEncrypt} disabled={busy || !plaintext}>
          Encrypt
        </button>
        <button onClick={handleDecrypt} disabled={busy || !ciphertext}>
          Decrypt
        </button>
      </div>

      {ciphertext ? (
        <label className="field">
          <span>Ciphertext (base64)</span>
          <textarea rows={3} className="mono" value={ciphertext} onChange={(event) => setCiphertext(event.target.value)} />
          <small className="muted">24-byte nonce prepended to the AEAD output. Edit it to watch decryption fail.</small>
        </label>
      ) : null}

      {roundTrip !== null ? (
        <div className="result">
          <div className="result-head">
            <strong>Decrypted</strong>
            <span className={roundTrip === plaintext ? 'badge ok' : 'badge bad'}>
              {roundTrip === plaintext ? 'matches original' : 'differs from original'}
            </span>
          </div>
          <code className="block wrap">{roundTrip}</code>
        </div>
      ) : null}

      {error ? <p className="warn small">{error}</p> : null}

      <div className="callout">
        <strong>Scope of this key</strong>
        <p>
          This encrypts to <em>this session key</em> — this site, this browser. It is not encryption to your account, so
          your other devices cannot read it, and signing out discards the key permanently. Seed has no public-key
          encryption primitive today, so account-wide encryption would need the account to publish an X25519 key first.
        </p>
      </div>
    </div>
  )
}
