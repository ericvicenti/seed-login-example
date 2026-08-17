import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import {useState} from 'react'
import * as seed from '../seed'

/** Step 2: sign content with the delegated key. */
export function SignPanel({session}: {session: StoredSession}) {
  const [message, setMessage] = useState('Hello from a third-party site.')
  const [signature, setSignature] = useState<{value: string; valid: boolean} | null>(null)
  const [blob, setBlob] = useState<{cid: string; size: number; valid: boolean} | null>(null)

  async function handleSign() {
    const bytes = await seed.signMessage(session, message)
    const valid = await seed.verifyMessage(session, message, bytes)
    setSignature({value: seed.toBase64(bytes), valid})
  }

  async function handleSignBlob() {
    setBlob(await seed.signBlob(session, 'Demo blob from the Seed login example'))
  }

  return (
    <div className="card">
      <h2>Sign content</h2>
      <p className="muted">
        Signing is local and instant. The vault isn't contacted again after sign-in — this site holds the delegated key.
      </p>

      <label className="field">
        <span>Message</span>
        <textarea rows={3} value={message} onChange={(event) => setMessage(event.target.value)} />
      </label>

      <div className="row">
        <button className="primary" onClick={handleSign} disabled={!message}>
          Sign message
        </button>
        <button onClick={handleSignBlob}>Sign a Seed blob</button>
      </div>

      {signature ? (
        <Result title="Ed25519 signature" valid={signature.valid} validLabel="verified">
          <code className="block mono wrap">{signature.value}</code>
          <small className="muted">64 bytes, over the exact UTF-8 bytes of the message.</small>
        </Result>
      ) : null}

      {blob ? (
        <Result title="Signed Seed blob" valid={blob.valid} validLabel="verified">
          <code className="block mono wrap">{blob.cid}</code>
          <small className="muted">
            {blob.size} bytes of DAG-CBOR, addressed by SHA-256 — the same format the network stores.
          </small>
        </Result>
      ) : null}
    </div>
  )
}

function Result({
  title,
  valid,
  validLabel,
  children,
}: {
  title: string
  valid: boolean
  validLabel: string
  children: React.ReactNode
}) {
  return (
    <div className="result">
      <div className="result-head">
        <strong>{title}</strong>
        <span className={valid ? 'badge ok' : 'badge bad'}>{valid ? validLabel : 'invalid'}</span>
      </div>
      {children}
    </div>
  )
}
