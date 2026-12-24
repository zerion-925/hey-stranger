# Add passkey sign-in

Sign people in without asking for an email or password. Each app gets its own stable ID. No developer account or client secret is required.

## Choose an integration

- [React](/docs/react) manages sign-in with one hook.
- [JavaScript](/docs/javascript) uses a hosted script or a bundled client.
- [Server](/docs/server) handles redirects and sessions on your backend.
- [Agent identities](/docs/agents) explains claiming and delegated access.

## Set two origins

The issuer is where hey-stranger runs. The app origin is where your users sign in. For a local test, run the issuer at `http://localhost:4173` and your app at `http://localhost:3000`.

Serve the callback at `http://localhost:3000/auth/callback` by default. If that route is taken, configure `/hey-stranger/callback` instead. Use a dedicated route without a query string, fragment or trailing slash. Both paths give the same app identity. Use HTTPS outside loopback development. Keep the scheme, host and port consistent. Each origin gets a different ID.

## Finish on the server

Create a passkey, save the recovery codes and approve your app. [Verify the identity token](/docs/server) on your backend before granting access. Then try denial and an expired token. Both should leave protected data inaccessible.
