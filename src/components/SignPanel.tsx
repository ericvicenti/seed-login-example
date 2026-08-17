import * as auth from '@seed-hypermedia/client/auth'
import * as blobs from '@seed-hypermedia/client/blobs'
import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import {useState} from 'react'
import {bytesToBase64} from '../seed-crypto'

interface SignedMessage {
  message: string
  signature: Uint8Array
  verified: boolean
}

interface SignedBlob {
  cid: string
  bytes: number
  verified: boolean
}

export function SignPanel({session}: {session: StoredSession}) {
  const [message, setMessage] = useState('Hello from a third-party site.')
  const [signed, setSigned] = useState<SignedMessage | null>(null)
  const [blob, setBlob] = useState<SignedBlob | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSignMessage() {
    setBusy(true)
    try {
      const data = new TextEncoder().encode(message)
      const signature = await auth.signWithSession(session, data)

      // Verify against the session's public key, which WebCrypto already holds.
      const verified = await crypto.subtle.verify(
        'Ed25519' as unknown as AlgorithmIdentifier,
        session.keyPair.publicKey,
        signature as BufferSource,
        data as BufferSource,
      )
      setSigned({message, signature, verified})
    } finally {
      setBusy(false)
    }
  }

  async function handleSignBlob() {
    setBusy(true)
    try {
      // A genuine protocol blob, signed by the delegated session key and
      // addressed the same way the rest of the network addresses blobs.
      const signer: blobs.Signer = {
        principal: blobs.principalFromString(session.principal),
        sign: (data) => auth.signWithSession(session, data),
      }
      const encoded = await blobs.createCapability(signer, signer.principal, 'AGENT', Date.now(), {
        label: 'Demo capability from the Seed login example',
      })
      setBlob({
        cid: encoded.cid.toString(),
        bytes: encoded.data.length,
        verified: blobs.verify(encoded.decoded),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <h2>Sign content</h2>
      <p className="muted">
        Signing happens entirely in this browser using the delegated session key. The vault is not contacted again after
        sign-in.
      </p>

      <label className="field">
        <span>Message</span>
        <textarea rows={3} value={message} onChange={(event) => setMessage(event.target.value)} />
      </label>

      <div className="row">
        <button className="primary" onClick={handleSignMessage} disabled={busy || !message}>
          Sign message
        </button>
        <button onClick={handleSignBlob} disabled={busy}>
          Sign a Seed blob
        </button>
      </div>

      {signed ? (
        <div className="result">
          <div className="result-head">
            <strong>Ed25519 signature</strong>
            <span className={signed.verified ? 'badge ok' : 'badge bad'}>
              {signed.verified ? 'verified' : 'invalid'}
            </span>
          </div>
          <code className="block mono wrap">{bytesToBase64(signed.signature)}</code>
          <small className="muted">64 bytes, over the exact UTF-8 bytes of the message.</small>
        </div>
      ) : null}

      {blob ? (
        <div className="result">
          <div className="result-head">
            <strong>Signed Capability blob</strong>
            <span className={blob.verified ? 'badge ok' : 'badge bad'}>{blob.verified ? 'verified' : 'invalid'}</span>
          </div>
          <code className="block mono wrap">{blob.cid}</code>
          <small className="muted">
            {blob.bytes} bytes of DAG-CBOR, content-addressed with SHA-256 — the same format the daemon stores.
          </small>
        </div>
      ) : null}
    </div>
  )
}
