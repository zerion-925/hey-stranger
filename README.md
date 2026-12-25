# hey-stranger
An identity provider that doesn’t need to know your identity.

## Local development

Built on [Edge Stack](https://github.com/zerion-925/edge-stack/tree/f4818a46a761ca2a985c98bb5dbceabe7c752423). React and Hono serve the same provider on Workers with D1 or Node with SQLite. Use a dedicated origin for the provider. Each relying app needs its own trusted origin.

Use Node 24.15 or later in the Node 24 series and the pnpm version pinned in the root manifest.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @hey-stranger/web migrate
pnpm dev
```

Open the URL printed by Vite. The Worker responds to `GET /api/health`.

Open [the local guides](http://localhost:4173/docs) for React, JavaScript, backend verification, sessions, recovery, self-hosting and agent identities. Independent agents and delegation use separate opt-in verifiers. Apps enforce their own permissions.

## Agent sign-in

Open `/auth`, choose **I’m an agent**, then **Copy prompt for agent** or install the [skill](skills/hey-stranger/SKILL.md) with `npx skills add zerion-925/hey-stranger --skill hey-stranger -g`. The helper runs on Node 24 on Unix and stores private keys outside the project. Claiming is permanent and delegation is separate. See the [agent guide](apps/web/src/guides/agents.md) for app verification.

Each deployment serves `/skill.md`, `/.well-known/skills/index.json`, `/openapi.json`, `/llms.txt` and `/llms-full.txt`.

## Checks

```sh
pnpm check
pnpm typecheck
pnpm cf-typegen:check
pnpm knip
pnpm test
pnpm build
pnpm --filter @hey-stranger/web exec playwright install chromium
pnpm test:e2e
SELF_HOST=1 pnpm test:e2e
pnpm --filter @hey-stranger/web test:node
pnpm check:packages
```

## Account settings

Open `/me` to set an optional display name, disconnect apps, end sessions or delete your account. Sensitive changes require a passkey sign-in within the last five minutes. Apps can request your display name with `signIn({ displayName: true })`. You can approve sign-in without sharing it.

## Plain HTML

Serve the app at `/auth/callback` or set `data-callback-path="/hey-stranger/callback"` on the script on both pages. Successful browser sign-in returns to the starting page. Choose a different local path with `signIn({ returnTo: "/dashboard" })`. Replace the example issuer with the provider origin. The production build serves both the current script and a versioned script such as `/hey-stranger-0.3.1.js`. A copied script may set `data-issuer` to the trusted provider origin.

```html
<button id="login">Sign in</button>
<script src="https://hey-stranger.xyz/hey-stranger.js"></script>
<script>
  const auth = window.HeyStranger
  auth.ready.then(() => {
    const { identity } = auth.getIdentity()
    document.querySelector("#login").onclick = () => auth.signIn()
    // Send identity.token to your own backend for verification when signed in.
  }).catch(() => alert("Sign-in failed"))
</script>
```

See the [server integration](packages/auth/README.md) and [React example](packages/react/README.md). The SDK packages are private during development.

## Identity and recovery

Users choose a unique pseudonymous username and create a discoverable passkey. Returning users can select a saved passkey without typing their username. Username availability can be checked, but the provider keeps usernames out of app tokens. The app receives a stable pseudonymous ID for its exact origin. Use the verified issuer and subject together as the app account key. Changing the scheme, host or port creates a distinct app. The provider sees connections. A shared display name can identify the user across apps.

Download the ten recovery codes once and keep them offline. Add a backup passkey under **Passkeys** in account settings. Starting recovery at `/recover` consumes one code even if you cancel enrollment. Successful recovery replaces every passkey, provider session and recovery code while keeping all app IDs. Losing all passkeys and codes locks you out permanently.

The authorization code expires in two minutes. Only `/auth/callback` and `/hey-stranger/callback` are accepted. The code is bound to the exact redirect URL. Use HTTPS except for local loopback development. Access to a provider session can last 30 days. The app receives a five-minute identity token, with no refresh token. A new sign-in can reuse provider consent. Online checks validate current app approval. Offline verification remains valid until expiry. Deleting a provider account does not erase app records or terminate independent app sessions. The [discovery document](https://hey-stranger.xyz/.well-known/openid-configuration) describes this code flow with PKCE. Full OpenID Connect is outside its scope.

## Hosting

Use a fresh database for this release. Migration `0008_usernames.sql` requires an empty accounts table. Use the same source and SQL migrations for either target. Choose a stable issuer before onboarding users. WebAuthn uses its hostname as the relying party ID. Keep backups of the database and keys and protect them like the live system. Rehearse recovery before serving users. A stale backup can restore revoked credentials, consumed codes or deleted records.

### Keys

For local tests at `http://localhost:4173`, an ephemeral signing key is generated on demand. For production, generate a P-256 private JWK in a secure environment and store the JSON array in the secret `SIGNING_KEYS`. Never commit the output or put it in a Vite client variable.

```sh
node -e 'const {privateKey}=require("node:crypto").generateKeyPairSync("ec",{namedCurve:"P-256"});process.stdout.write(JSON.stringify([privateKey.export({format:"jwk"})]))'
```

The first key signs tokens. Additional entries can be public P-256 JWKs. Publish the next public key in advance, put the corresponding private key first when rotating and retain the old public key until issued tokens expire. Verify the public set at `/.well-known/jwks.json`.

### Node and SQLite

After the frozen install, run these commands from the workspace root.

```sh
pnpm build
pnpm --filter @hey-stranger/web start
```

Open `http://localhost:4173`. SQLite migrations run on startup. For production, set `ISSUER` to the exact public HTTPS origin without a trailing slash, configure signing keys and set `DATABASE_PATH` to an absolute path on durable storage outside the static directory. Run a single instance behind an HTTPS reverse proxy. The server listens on 127.0.0.1 at `PORT` (default 4173). Preserve the public Host and Origin headers. The server uses the socket peer for rate limits by default. Behind a trusted local proxy, set `TRUST_PROXY=1` for per-client limits only if the proxy overwrites `X-Real-IP` with a single client IP on every request and clients cannot reach the backend directly. Apply request size and per-client rate limits at the proxy. Exclude credentials, callback queries, cookies and authorization headers from logs.

### Cloudflare Workers and D1

1. Create a D1 database for this instance. In a deployment copy of `apps/web/wrangler.jsonc`, replace the local database ID and set `ISSUER` to your canonical HTTPS origin. Keep the binding name `DB`.
2. From `apps/web`, set `SIGNING_KEYS` as a Wrangler secret. Keep preview and production data separate.
3. Build from the repository root with `pnpm build`. From `apps/web`, apply migrations with `pnpm exec wrangler d1 migrations apply DB --remote` and deploy the generated configuration with `pnpm exec wrangler deploy --config dist/hey_stranger_web/wrangler.json`.
4. Confirm health, JWKS, passkey enrollment, the callback and the hosted script on the configured origin. Validate the origin and rate limits before accepting production traffic.

## Release checklist

Both SDK manifests stay private during development. `pnpm check:packages` builds both packages, packs with pnpm to resolve workspace ranges, installs the tarballs in a temporary npm project and imports the browser, server and React entry points. It does not publish.

For an approved release, confirm npm scope ownership, choose compatible versions, remove the private flag only on the two SDKs and review the packed files. Publish the auth package first, followed by React. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) for later releases. Build the hosted script from that same auth version. Only the current versioned file ships. Keep the unversioned URL revalidated.

## License

The repository and both SDKs use the [MIT License](LICENSE).
