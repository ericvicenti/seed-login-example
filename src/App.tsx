import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import {useCallback, useEffect, useRef, useState} from 'react'
import {SignInPanel} from './components/SignInPanel'
import {AccountPanel} from './components/AccountPanel'
import {SignPanel} from './components/SignPanel'
import {EncryptPanel} from './components/EncryptPanel'
import * as session from './seed-session'

export function App() {
  const [account, setAccount] = useState<session.StoredAccount | null>(null)
  const [signingSession, setSigningSession] = useState<StoredSession | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  // StrictMode double-invokes effects in dev; the callback params are consumed
  // exactly once, so guard against replaying them against a cleared session.
  const initialized = useRef(false)

  useEffect(() => {
    if (initialized.current) return
    initialized.current = true

    void (async () => {
      try {
        const returning = await session.completeSignIn()
        const current = returning ?? session.getStoredAccount()
        if (!current) return

        const stored = await session.getSession(current)
        if (!stored) {
          // The account record outlived its signing key (e.g. site data cleared).
          session.clearStoredAccount()
          return
        }
        setAccount(current)
        setSigningSession(stored)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  const handleSignOut = useCallback(async () => {
    if (!account) return
    await session.signOut(account)
    setAccount(null)
    setSigningSession(null)
    setError(null)
  }, [account])

  return (
    <div className="page">
      <header className="header">
        <h1>Sign in with Seed</h1>
        <p className="subtitle">
          An example third-party site that authenticates against a Seed vault, then signs and encrypts content with the
          delegated key.
        </p>
      </header>

      {error ? (
        <div className="card error" role="alert">
          <strong>Something went wrong</strong>
          <p>{error}</p>
          <button onClick={() => setError(null)}>Dismiss</button>
        </div>
      ) : null}

      {loading ? (
        <div className="card muted">Checking for an existing session…</div>
      ) : account && signingSession ? (
        <>
          <AccountPanel account={account} session={signingSession} onSignOut={handleSignOut} />
          <SignPanel session={signingSession} />
          <EncryptPanel session={signingSession} />
        </>
      ) : (
        <SignInPanel onError={setError} />
      )}

      <footer className="footer">
        <p>
          The vault never hands over your account key. It signs a <code>Capability</code> delegating the{' '}
          <code>AGENT</code> role to a non-extractable session key this site generated, and that key does the signing
          locally.
        </p>
      </footer>
    </div>
  )
}
