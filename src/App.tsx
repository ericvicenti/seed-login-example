import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import {useEffect, useRef, useState} from 'react'
import {AccountPanel} from './components/AccountPanel'
import {EncryptPanel} from './components/EncryptPanel'
import {SignInPanel} from './components/SignInPanel'
import {SignPanel} from './components/SignPanel'
import * as seed from './seed'

export function App() {
  const [account, setAccount] = useState<seed.Account | null>(null)
  const [session, setSession] = useState<StoredSession | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  // React StrictMode runs effects twice in dev. The callback params can only be
  // consumed once, so make sure we only try it once.
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true

    void (async () => {
      try {
        // Either we just came back from the vault, or we were already signed in.
        const current = (await seed.completeSignIn()) ?? seed.getStoredAccount()
        if (!current) return

        const stored = await seed.loadSession(current)
        if (!stored) {
          // The account outlived its key (site data cleared) — start over.
          seed.clearStoredAccount()
          return
        }

        setAccount(current)
        setSession(stored)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  async function handleSignOut() {
    if (!account) return
    await seed.signOut(account)
    setAccount(null)
    setSession(null)
    setError(null)
  }

  return (
    <div className="page">
      <header className="header">
        <h1>Sign in with Seed</h1>
        <p className="subtitle">
          An example site that signs in through a Seed vault, then signs and encrypts content with the key the vault
          delegates to it.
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
      ) : account && session ? (
        <>
          <AccountPanel account={account} session={session} onSignOut={handleSignOut} />
          <SignPanel session={session} />
          <EncryptPanel session={session} />
        </>
      ) : (
        <SignInPanel onError={setError} />
      )}

      <footer className="footer">
        <p>
          Your account key never leaves the vault. It signs a <code>Capability</code> delegating limited authority to a
          key this site generated, and that key does the signing locally.
        </p>
      </footer>
    </div>
  )
}
