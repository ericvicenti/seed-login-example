import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import * as seed from '../seed'

/** Who's signed in, and what the vault handed us. */
export function AccountPanel({
  account,
  session,
  onSignOut,
}: {
  account: seed.Account
  session: StoredSession
  onSignOut: () => void
}) {
  return (
    <div className="card">
      <div className="account-head">
        {account.avatar ? (
          <img className="avatar" src={avatarUrl(account)} alt="" />
        ) : (
          <div className="avatar placeholder" aria-hidden="true" />
        )}
        <div>
          <h2>{account.name || 'Signed in'}</h2>
          <p className="muted mono">{seed.shorten(account.principal)}</p>
        </div>
        <button className="ghost" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <dl className="facts">
        <Fact label="Account">{account.principal}</Fact>
        <Fact label="Session key (this site only)">{session.principal}</Fact>
        <Fact label="Capability">{account.capabilityCid}</Fact>
        <div>
          <dt>Vault</dt>
          <dd className="wrap">
            <a href={seed.accountSettingsUrl(account)} target="_blank" rel="noreferrer">
              {new URL(account.vaultUrl).origin}
            </a>
          </dd>
        </div>
      </dl>

      <p className="muted small">
        The capability is a public signed blob, not a secret. What grants authority is holding the session key it points
        at — and that key can't be read out of this browser.
      </p>
    </div>
  )
}

function Fact({label, children}: {label: string; children: string}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="mono wrap">{children}</dd>
    </div>
  )
}

/** Avatars are usually IPFS CIDs; serve them through the vault's gateway. */
function avatarUrl(account: seed.Account): string {
  const avatar = account.avatar!
  if (/^https?:\/\//i.test(avatar)) return avatar
  return `${new URL(account.vaultUrl).origin}/ipfs/${avatar.replace(/^ipfs:\/\//i, '')}`
}
