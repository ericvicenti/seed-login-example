import type {StoredSession} from '@seed-hypermedia/client/hmauth'
import * as session from '../seed-session'

export function AccountPanel({
  account,
  session: signingSession,
  onSignOut,
}: {
  account: session.StoredAccount
  session: StoredSession
  onSignOut: () => void
}) {
  return (
    <div className="card">
      <div className="account-head">
        {account.avatar ? (
          <img className="avatar" src={ipfsToHttp(account.avatar, account.vaultUrl)} alt="" />
        ) : (
          <div className="avatar placeholder" aria-hidden="true" />
        )}
        <div>
          <h2>{account.name || 'Signed in'}</h2>
          <p className="muted mono">{session.shortPrincipal(account.accountPrincipal)}</p>
        </div>
        <button className="ghost" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <dl className="facts">
        <div>
          <dt>Account principal</dt>
          <dd className="mono wrap">{account.accountPrincipal}</dd>
        </div>
        <div>
          <dt>Session key (this site only)</dt>
          <dd className="mono wrap">{signingSession.principal}</dd>
        </div>
        <div>
          <dt>Capability CID</dt>
          <dd className="mono wrap">{account.capabilityCid}</dd>
        </div>
        <div>
          <dt>Vault</dt>
          <dd className="wrap">
            <a href={session.accountSettingsUrl(account.vaultUrl, account.accountPrincipal)} target="_blank" rel="noreferrer">
              {new URL(account.vaultUrl).origin}
            </a>
          </dd>
        </div>
        {account.notifyServerUrl ? (
          <div>
            <dt>Notification server</dt>
            <dd className="wrap">{account.notifyServerUrl}</dd>
          </div>
        ) : null}
      </dl>

      <p className="muted small">
        The capability is a signed, public blob — it is not a secret. Authority comes from holding the session key it
        delegates to, which stays non-extractable in this browser.
      </p>
    </div>
  )
}

/** Profile avatars are usually IPFS CIDs; render them through the vault's gateway. */
function ipfsToHttp(avatar: string, vaultUrl: string): string {
  if (/^https?:\/\//i.test(avatar)) return avatar
  const cid = avatar.replace(/^ipfs:\/\//i, '')
  return `${new URL(vaultUrl).origin}/ipfs/${cid}`
}
