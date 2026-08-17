# Sign in with Seed — example site

A minimal third-party website that authenticates users against a [Seed Hypermedia](https://hyper.media) identity vault,
then signs and encrypts content with the key the vault delegates to it.

Everything runs in the browser. There is no backend.

```bash
npm install
npm run dev     # http://localhost:5173
```

---

## What this demonstrates

| Panel            | What it shows                                                                       |
| ---------------- | ----------------------------------------------------------------------------------- |
| Connect          | Redirect-based sign-in against any vault (default `https://hyper.media`, editable)   |
| Account          | The account principal, the site-scoped session key, and the signed capability        |
| Sign content     | Ed25519 signatures, plus a real content-addressed DAG-CBOR protocol blob             |
| Encrypt content  | XChaCha20-Poly1305 with a key derived from the session key                           |

## How sign-in works

Seed's delegation flow looks like OAuth, but nothing secret ever crosses the wire. The account's private key stays
inside the vault; your site gets a *capability* that delegates limited authority to a key your site generated itself.

```
                 ┌──────────────────────────────────────────────┐
                 │  1. generate non-extractable Ed25519 keypair  │
   your site ───▶│  2. sign the request URL with it (proof)      │
                 └──────────────────┬───────────────────────────┘
                                    │  redirect
                                    ▼
                 ┌──────────────────────────────────────────────┐
                 │  vault: authenticate user (passkey/password)  │
                 │  show consent for your origin                 │
                 │  sign a Capability -> your session key        │
                 └──────────────────┬───────────────────────────┘
                                    │  redirect back with ?data=&state=
                                    ▼
                 ┌──────────────────────────────────────────────┐
   your site ───▶│  verify CIDs + signatures, store session      │
                 │  sign locally from now on — vault not needed  │
                 └──────────────────────────────────────────────┘
```

The private key is created with `extractable: false`, so it cannot be exported by JavaScript — not by your own code,
and not by an attacker who gets script execution on your origin. They could *use* it while they have a foothold, but
they cannot exfiltrate it, and the user can revoke the delegation without rotating their account key.

### The request

Your site navigates the user to the vault's `/delegate` endpoint:

```
https://hyper.media/vault/delegate
  ?client_id=https%3A%2F%2Fexample.com     # your bare origin: https, no path/query/fragment
  &redirect_uri=https%3A%2F%2Fexample.com%2F  # must share client_id's origin
  &session_key=z6Mk…                       # base58btc principal of your new keypair
  &state=<base64url, >=16 bytes>           # CSRF correlation
  &ts=<Date.now()>                         # within -24h / +60s of vault time
  &site_name=My%20Site                     # optional, display only — the vault always shows the real hostname
  &proof=<base64url Ed25519 signature>     # MUST be the final parameter
```

`proof` signs the exact URL string *without* the trailing `&proof=…`. That proves you hold the private key for
`session_key` and binds the request to this vault's origin. Reordering the parameters invalidates it.

### The callback

On approval the vault redirects to your `redirect_uri` with `?data=&state=`, where `data` is
`base64url(gzip(dag-cbor(…)))` containing the account principal, the signed `Capability`, its CID, and optionally the
account's `Profile` and a notification server URL. On refusal you get `?error=access_denied&state=`.

`handleCallback()` validates all of it: state match, CID recomputation, signature verification, and that the capability
actually delegates to *your* session key and was signed by the account it claims.

## Using it in your own site

```bash
npm install @seed-hypermedia/client zod
```

```ts
import * as auth from '@seed-hypermedia/client/auth'

const VAULT_URL = 'https://hyper.media/vault/delegate'

// 1. Send the user to their vault.
async function signIn() {
  const url = await auth.startAuth({
    vaultUrl: VAULT_URL,
    clientId: window.location.origin,
    redirectUri: `${window.location.origin}/`,
    siteName: 'My Site',
  })
  window.location.href = url // full navigation; this flow cannot run in an iframe
}

// 2. Call this on every page load. Returns null when there's nothing to consume.
const result = await auth.handleCallback({vaultUrl: VAULT_URL})
if (result) {
  console.log('signed in as', result.accountPrincipal)
}

// 3. Sign as the user, from then on, with no further vault round-trips.
const session = await auth.getSession(VAULT_URL)
const signature = await auth.signWithSession(session!, new TextEncoder().encode('hello'))
```

To publish signed content to the network, adapt the session into an `HMSigner` and hand it to any of the blob builders:

```ts
import {createComment, createSeedClient} from '@seed-hypermedia/client'
import * as auth from '@seed-hypermedia/client/auth'

const signer = auth.createSessionSigner(session!)
const client = createSeedClient('https://hyper.media')

const payload = await createComment({docId, docVersion, getContent}, signer)
await client.publish(payload)
```

Publish the capability blob alongside your content so other nodes can resolve the delegation back to the account.

### Requirements and gotchas

- **Secure context.** `crypto.subtle` needs https, or `localhost`. The vault rejects non-https `client_id` values
  except for `localhost` / `127.0.0.1`. Use `localhost` in dev, not a LAN IP.
- **`client_id` must be a bare origin** — no path, no query string, no fragment — and `redirect_uri` must share it.
- **IndexedDB is required.** A non-extractable `CryptoKey` cannot be stored in `localStorage`; that's why the default
  session store uses IndexedDB. Pass your own `store` to `AuthOptions` if you need different persistence.
- **Browser support.** Needs WebCrypto Ed25519 and `CompressionStream`. That rules out Safari before 16.4.
- **zod 3 only.** The client package is not compatible with zod 4.

## Configuring a different vault

The vault is not hardcoded anywhere — it is just a URL. The sign-in panel accepts an origin (`hyper.media`), a mount
point (`https://my-vault.example.com/vault`), or a full delegation endpoint, and normalizes it to `/vault/delegate`.
The chosen vault is remembered in `localStorage` and is the key the session is stored under, so a user can hold
sessions with several vaults at once.

Self-hosted vaults are configured through `SEED_VAULT_*` environment variables — see `vault/src/config.ts` in the Seed
repo. Note that `SEED_VAULT_RP_ORIGIN` must match the origin users actually reach, because the vault refuses delegation
requests whose inferred origin differs from its configured one.

## About the encryption panel

This is the honest part. Seed does **not** currently have a public-key encryption primitive — no X25519, no ECDH — and
the delegated session key is a non-extractable Ed25519 *signing* key, which cannot be converted into one.

So the demo derives a symmetric key from the signing key: Ed25519 signatures are deterministic (RFC 8032), so signing a
fixed domain-separated label always yields the same 64 bytes, and only the key holder can produce them. HKDF-SHA256
turns those into a 32-byte key for XChaCha20-Poly1305.

That gives you encrypt-to-myself-on-this-device. It is **not** encryption to an account: your other devices hold
different session keys and cannot decrypt it, and signing out destroys the key for good. Real account-scoped encryption
would require the account to publish an X25519 encryption key from the vault — which does not exist yet.

## Local development against a Seed checkout

`package.json` points at a sibling Seed checkout so the example tracks local protocol changes:

```json
"@seed-hypermedia/client": "file:../Seed/frontend/packages/client"
```

Swap it for a published version to consume it the way a real third party would:

```bash
npm install @seed-hypermedia/client@latest
```

> **Heads up:** versions up to and including `0.0.68` are broken on npm — the published `exports` map pointed at
> TypeScript sources that were not shipped in the tarball, so a bare import fails to resolve. Use a release newer than
> `0.0.68`, or the local `file:` dependency above.

To run against a vault on your own machine, start the Seed dev stack (the vault listens on `:3030`) and enter
`http://localhost:3030` in the vault field.

## Layout

```
src/
  App.tsx              session bootstrap and layout
  seed-session.ts      vault URL handling, sign-in/out, cached public account facts
  seed-crypto.ts       key derivation and symmetric encryption
  components/
    SignInPanel.tsx    vault picker and redirect
    AccountPanel.tsx   account, session key, capability
    SignPanel.tsx      signatures and protocol blobs
    EncryptPanel.tsx   encrypt/decrypt round trip
```

## Further reading

- `docs/vault-session-key-delegation.md` in the Seed repo — the protocol spec
- `frontend/packages/client/src/hmauth.ts` — parameters, validation, proof, callback encoding
- `frontend/packages/client/src/auth.ts` — the browser session module used here
