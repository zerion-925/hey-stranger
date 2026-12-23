# Add passkey sign-in

Give each person a stable ID for your app without asking for their email, phone number or a password. You can try the full flow locally without a developer account or client secret.

## Choose an integration

- [React](/docs/react) handles the redirect and sign-in state with one hook.
- [JavaScript](/docs/javascript) works with a script tag or a bundled browser client.
- [Server](/docs/server) handles the redirect on your backend and creates a session cookie.
- [Agent identities](/docs/agents) covers independent agents, claiming and delegated access.

The SDK packages are still private. Use the workspace builds during development or try the script from a [local provider](/docs/self-hosting).

## Set two origins

The issuer is where hey-stranger runs. The app origin is where your users sign in. For a local test, run the issuer at `http://localhost:4173` and your app at `http://localhost:3000`.

Serve the callback at exactly `http://localhost:3000/auth/callback`. Use HTTPS outside loopback development. Keep the scheme, host and port consistent. Each origin gets a different ID.

## Finish on the server

Create a passkey, save the recovery codes and approve your app. [Verify the identity token](/docs/server) on your backend before granting access. Then try denial and an expired token. Both should leave protected data inaccessible.
