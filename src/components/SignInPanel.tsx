import {useState} from 'react'
import * as session from '../seed-session'

export function SignInPanel({onError}: {onError: (message: string) => void}) {
  const [vaultInput, setVaultInput] = useState(session.DEFAULT_VAULT_ORIGIN)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)

  const resolved = safeNormalize(vaultInput)

  async function handleSignIn() {
    if (!resolved) {
      onError(`"${vaultInput}" is not a valid vault URL.`)
      return
    }
    setBusy(true)
    try {
      await session.signIn({vaultUrl: resolved, email})
    } catch (err) {
      setBusy(false)
      onError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="card">
      <h2>Connect your identity</h2>
      <p className="muted">
        You'll be redirected to your vault to approve this site. Approving creates a session key scoped to{' '}
        <code>{window.location.origin}</code>.
      </p>

      <label className="field">
        <span>Vault</span>
        <input
          type="text"
          value={vaultInput}
          onChange={(event) => setVaultInput(event.target.value)}
          placeholder={session.DEFAULT_VAULT_ORIGIN}
          spellCheck={false}
          autoCapitalize="off"
        />
        <small className="muted">
          {resolved ? (
            <>
              Delegation endpoint: <code>{resolved}</code>
            </>
          ) : (
            <span className="warn">Not a valid URL</span>
          )}
        </small>
      </label>

      <label className="field">
        <span>
          Email <span className="muted">(optional)</span>
        </span>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          spellCheck={false}
        />
        <small className="muted">Pre-fills the vault's sign-in form. Nothing is sent from this page.</small>
      </label>

      <button className="primary" onClick={handleSignIn} disabled={busy || !resolved}>
        {busy ? 'Redirecting…' : 'Sign in with Seed'}
      </button>
    </div>
  )
}

function safeNormalize(input: string): string | null {
  try {
    return session.normalizeVaultUrl(input)
  } catch {
    return null
  }
}
