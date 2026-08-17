import {useState} from 'react'
import * as seed from '../seed'

/** Step 1: pick a vault and redirect to it. */
export function SignInPanel({onError}: {onError: (message: string) => void}) {
  // Defaults to the public vault, so nothing needs to run locally.
  const [vault, setVault] = useState(seed.DEFAULT_VAULT_URL)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)

  // Show the user exactly where they'll be sent.
  let endpoint: string | null = null
  try {
    endpoint = seed.normalizeVaultUrl(vault)
  } catch {
    endpoint = null
  }

  async function handleSignIn() {
    if (!endpoint) return
    setBusy(true)
    try {
      await seed.signIn(endpoint, email)
    } catch (err) {
      setBusy(false)
      onError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="card">
      <h2>Connect your identity</h2>
      <p className="muted">
        You'll be sent to your vault to approve this site. Approving creates a signing key scoped to{' '}
        <code>{window.location.origin}</code>.
      </p>

      <label className="field">
        <span>Vault</span>
        <input
          type="text"
          value={vault}
          onChange={(event) => setVault(event.target.value)}
          placeholder={seed.DEFAULT_VAULT_URL}
          spellCheck={false}
          autoCapitalize="off"
        />
        <small className="muted">
          {endpoint ? (
            <>
              Redirects to <code>{endpoint}</code>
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
        <small className="muted">Only pre-fills the vault's own sign-in form.</small>
      </label>

      <button className="primary" onClick={handleSignIn} disabled={busy || !endpoint}>
        {busy ? 'Redirecting…' : 'Sign in with Seed'}
      </button>
    </div>
  )
}
