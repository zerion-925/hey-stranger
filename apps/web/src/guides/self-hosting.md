# Self-hosting

Use a dedicated stable HTTPS origin. Its hostname is the WebAuthn relying party ID. Changing it can prevent existing passkeys from working.

Use a fresh database for this release. Migration `0008_usernames.sql` requires an empty accounts table and does not assign usernames to existing accounts.

## Run locally

Clone the [repository](https://github.com/zerion-925/hey-stranger). Use Node 24.15 or later in the Node 24 series with the pinned pnpm version.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @hey-stranger/web start
```

Open `http://localhost:4173`. Local signing keys are temporary. Try the [script tag](/docs/javascript) from a second origin. Create a passkey, save recovery codes and verify the callback on your server.

## Node and SQLite

Set `ISSUER` to your exact HTTPS origin without a trailing slash. Store `SIGNING_KEYS` as a secret JSON array of private P-256 JWKs. See the [key generation instructions](https://github.com/zerion-925/hey-stranger#keys). Keep previous public keys available during token expiry.

Set `DATABASE_PATH` to durable storage outside public assets. Migrations run at startup. Use one instance behind an HTTPS proxy. Preserve Host and Origin. Limit request sizes and per-client request rates at the proxy. The server uses the socket address for rate limits by default. Set `TRUST_PROXY=1` only when your local proxy overwrites `X-Real-IP` with a single client IP on every request and the backend is inaccessible directly. Otherwise users behind the proxy share a limit.

## Workers and D1

Create a D1 database. Set its ID and the issuer in your deployment copy of `apps/web/wrangler.jsonc`. Keep the binding name `DB`. Build from the repository root, then run these commands from `apps/web` for the intended deployment.

```sh
pnpm exec wrangler secret put SIGNING_KEYS
pnpm exec wrangler d1 migrations apply DB --remote
pnpm exec wrangler deploy --config dist/hey_stranger_web/wrangler.json
```

## Before taking traffic

Check `/api/health`, `/.well-known/jwks.json`, the hosted script and a real sign-in. Protect database and key backups. Test recovery before enrolling users. Keep cookies, credentials and callback query strings out of logs.
