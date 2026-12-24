# Add passkey sign-in

Sign people in without asking for an email or password. Each app gets its own stable ID. No developer account or client secret is required.

## Choose an integration

- [React](/docs/react) manages sign-in with one hook.
- [JavaScript](/docs/javascript) uses a hosted script or a bundled client.
- [Server](/docs/server) handles redirects and sessions on your backend.
- [Agent identities](/docs/agents) explains claiming and delegated access.

## Set two origins

The issuer is where hey-stranger runs. The app origin is where your users sign in. Start with `https://hey-stranger.xyz` and an app at `http://127.0.0.1:3000`. For a [self-hosted provider](/docs/self-hosting), replace the issuer everywhere, including the script URL.

Serve the callback at `http://127.0.0.1:3000/auth/callback` by default. If that route is taken, configure `/hey-stranger/callback` instead. Use a dedicated route without a query string, fragment or trailing slash. Both paths give the same app identity. Use HTTPS outside loopback development. Keep the scheme, host and port consistent. Each origin gets a different ID.

## Finish on the server

Create a passkey, save the recovery codes and approve your app. [Verify the identity token](/docs/server) on your backend before granting access. Then try denial and an expired token. Both should leave protected data inaccessible.

## Install the SDK

The [hosted script](/docs/javascript) works without npm. To use the server verifier or React before publication, clone the [repository](https://github.com/zerion-925/hey-stranger) and build local packages with Node 24 and the pinned pnpm version.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @hey-stranger/auth build
pnpm --filter @hey-stranger/react build
mkdir -p ../sdk
(cd packages/auth && pnpm pack --pack-destination ../../../sdk)
(cd packages/react && pnpm pack --pack-destination ../../../sdk)
```

In a sibling app folder run `npm install ../sdk/hey-stranger-auth-*.tgz`. For React, install both tarballs together with `npm install ../sdk/hey-stranger-*.tgz` in a React 18 or newer project. The server entry is `@hey-stranger/auth/server`.

## API reference

- [Browser client](/docs/javascript#browser-api) and [React hook](/docs/react) handle the user’s redirect.
- [Server verification](/docs/server) covers the app cookie, protected requests and errors.
- [Discovery](/.well-known/openid-configuration) lists provider metadata. [OpenAPI](/openapi.json) describes HTTP requests. [llms.txt](/llms.txt) links to each guide as Markdown.
