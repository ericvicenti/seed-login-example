# Sign in with Seed — example site

A small, self-contained website that signs in through a [Seed Hypermedia](https://hyper.media) identity vault, then
**signs** and **encrypts** content with the key the vault delegates to it.

Everything runs in the browser. There is no backend, and nothing needs to run locally — sign-in goes to the public
vault at `https://hyper.media/vault` by default.

```bash
git clone https://github.com/ericvicenti/seed-login-example && cd seed-login-example && npm install && npm run dev
```

Then open http://localhost:5173.

---

## What it does

1. **Sign in** — redirect to a vault, come back with a delegated signing key
2. **Sign** — Ed25519 signatures, plus a real content-addressed Seed protocol blob
3. **Encrypt** — XChaCha20-Poly1305 with a key derived from that same signing key

All of the Seed integration lives in one file, [`src/seed.ts`](src/seed.ts) — about 200 commented lines. The components
are just UI on top of it.

```
src/
  seed.ts                    all Seed integration: sign in, sign, encrypt
  App.tsx                    session bootstrap and layout
  components/
    SignInPanel.tsx          pick a vault, redirect
    AccountPanel.tsx         account, session key, capability
    SignPanel.tsx            signatures and protocol blobs
    EncryptPanel.tsx         encrypt/decrypt round trip
scripts/
  verify-crypto.ts           headless check of the sign + encrypt paths
```

Run `npm run verify` to exercise the crypto without a browser.

## How sign-in works

It looks like OAuth, but nothing secret crosses the wire. Your account's private key never leaves the vault. Instead,
your site gets a **capability** that delegates limited authority to a key the site generated itself.

```
                 ┌──────────────────────────────────────────────┐
                 │  1. generate a non-extractable Ed25519 key    │
   your site ───▶│  2. sign the request URL with it (proof)      │
                 └──────────────────┬───────────────────────────┘
                                    │  redirect
                                    ▼
                 ┌──────────────────────────────────────────────┐
                 │  vault: authenticate (passkey or password)    │
                 │  show consent for your origin                 │
                 │  sign a Capability ──▶ your session key       │
                 └──────────────────┬───────────────────────────┘
                                    │  redirect back: ?data=&state=
                                    ▼
                 ┌──────────────────────────────────────────────┐
   your site ───▶│  verify CIDs + signatures, store the session  │
                 │  sign locally from here on — vault not needed │
                 └──────────────────────────────────────────────┘
```

The key is created with `extractable: false`, so JavaScript cannot export it — not your code, not an attacker who gets
script execution on your origin. They could *use* it while they have a foothold, but they cannot steal it, and the user
can revoke the delegation without rotating their account key.

### The request

```
https://hyper.media/vault/delegate
  ?client_id=https%3A%2F%2Fexample.com        # your bare origin: https, no path/query/fragment
  &redirect_uri=https%3A%2F%2Fexample.com%2F  # must share client_id's origin
  &session_key=z6Mk…                          # base58btc principal of your new key
  &state=<base64url, >=16 bytes>              # CSRF correlation
  &ts=<Date.now()>                            # within -24h / +60s of vault time
  &site_name=My%20Site                        # optional; display only
  &proof=<base64url Ed25519 signature>        # MUST be the final parameter
```

`proof` signs the exact URL string *without* the trailing `&proof=…`, which proves you hold the private key for
`session_key`. Reordering the parameters invalidates it.

### The callback

On approval the vault redirects to `redirect_uri` with `?data=&state=`, where `data` is
`base64url(gzip(dag-cbor(…)))` holding the account principal, the signed `Capability`, its CID, and optionally the
account `Profile`. On refusal you get `?error=access_denied&state=`.

`handleCallback()` validates all of it: state match, CID recomputation, signature verification, and that the capability
really delegates to *your* key.

## Using this in your own site

```bash
npm install @seed-hypermedia/client zod
```

```ts
import * as auth from '@seed-hypermedia/client/auth'

const VAULT = 'https://hyper.media/vault/delegate'

// 1. Send the user to their vault.
window.location.href = await auth.startAuth({
  vaultUrl: VAULT,
  clientId: window.location.origin,
  redirectUri: `${window.location.origin}/`,
  siteName: 'My Site',
})

// 2. Call this on every page load; returns null when there's nothing to consume.
const result = await auth.handleCallback({vaultUrl: VAULT})

// 3. Sign as the user, with no further vault round-trips.
const session = await auth.getSession(VAULT)
const signature = await auth.signWithSession(session!, new TextEncoder().encode('hello'))
```

To publish signed content, adapt the session into an `HMSigner` and hand it to any blob builder:

```ts
import {createComment, createSeedClient} from '@seed-hypermedia/client'

const signer = auth.createSessionSigner(session!)
const client = createSeedClient('https://hyper.media')
await client.publish(await createComment({docId, docVersion, getContent}, signer))
```

Publish the capability blob alongside your content so other nodes can resolve the delegation back to the account.

### Gotchas

- **Secure context required.** `crypto.subtle` needs https or `localhost`. The vault rejects non-https `client_id`
  except for `localhost` / `127.0.0.1` — so use `localhost` in dev, not a LAN IP.
- **`client_id` must be a bare origin** (no path, query, or fragment), and `redirect_uri` must share it.
- **IndexedDB is required.** A non-extractable `CryptoKey` can't live in `localStorage`.
- **Browser support:** needs WebCrypto Ed25519 and `CompressionStream` — Safari 16.4+.
- **zod 3 only.** The client package is not compatible with zod 4.

## Using a different vault

The vault is just a URL. The sign-in field accepts an origin (`hyper.media`), a mount point
(`https://my-vault.example.com/vault`), or a full delegation endpoint, and normalizes each to `/vault/delegate`. The
choice is remembered and is also the key the session is stored under, so you can hold sessions with several vaults at
once.

For a vault on your own machine, start the Seed dev stack and enter `http://localhost:3030`.

## About the encryption

Being upfront: Seed has **no public-key encryption** — no X25519, no ECDH — and the delegated key is a non-extractable
Ed25519 *signing* key that cannot be converted into one.

So the key is derived *from* the signing key. Ed25519 signatures are deterministic (RFC 8032 — the nonce is derived by
hashing the private key with the message, not from randomness), so signing one fixed label always returns the same 64
bytes, and only the key holder can produce them. HKDF-SHA256 turns those into a 32-byte key for XChaCha20-Poly1305.

That gives you encrypt-to-myself-on-this-device. It is **not** encryption to an account: your other devices hold
different session keys and cannot read it, and signing out destroys the key permanently. Account-scoped encryption
would require the vault to publish an X25519 key per account, which does not exist yet.

## The vendored client package

`@seed-hypermedia/client` is installed from `vendor/seed-hypermedia-client.tgz` rather than npm, so this repo works
standalone with no Seed checkout required.

The reason is that published versions **up to and including `0.0.68` cannot be imported at all** — the manifest's
`exports` pointed at TypeScript sources that were not included in the tarball, so a bare import fails with
`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`. The vendored build is packed from the fix.

Once a release newer than `0.0.68` is on npm, drop the vendored file and switch to it:

```bash
rm -rf vendor && npm install @seed-hypermedia/client@latest
```

## Further reading

- `docs/vault-session-key-delegation.md` in the Seed repo — the protocol spec
- `frontend/packages/client/src/hmauth.ts` — parameters, validation, proof, callback encoding
- `frontend/packages/client/src/auth.ts` — the browser session module used here
