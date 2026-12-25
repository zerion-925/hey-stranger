# Server verification

The app owns its session. This Node example accepts a Hey Stranger token at `POST /api/session`, creates an opaque cookie, protects `GET /api/me` and signs out at `POST /api/logout`. Those routes live on your app’s origin.

## Run the example

[Install the auth SDK](/docs#install-the-sdk) in an empty app folder. Save the three [homepage snippets](/) in that folder as `login.html`, `callback.html` and `server.mjs`, in order. Save this helper alongside them as `session.mjs`.

```js
<!-- session.mjs -->
```

Run `node server.mjs` and open `http://127.0.0.1:3000`. Keep that exact address throughout. Sign in and visit `/api/me` to see the verified issuer and user ID. Reload to check the cookie. From the app’s console, run the following to sign out, then check that `/api/me` returns 401.

```js
await fetch("/api/logout", { method: "POST" })
HeyStranger.signOut()
```

This single-process example keeps sessions in memory for one hour. Restarting clears them. For production, use a durable session store with expiry and set `appOrigin` to your exact HTTPS origin. Keep the issuer fixed in server configuration. Use the verified issuer and user ID together to look up your records.

## Verification errors

`createStrangerVerifier` checks the ES256 signature, issuer, audience, human subject, token ID and lifetime. Set `authorizationCheck: "required"` to also check live approval. The default offline mode can accept a revoked token until it expires.

Catch `VerificationError` from `@hey-stranger/auth/server`. Deny access on every failure.

- Return 401 for `invalid_token`, `expired` or `revoked`. The user can sign in again.
- Return 503 for `unavailable`. Keep existing app sessions intact and retry later. Sending someone back through sign-in won’t fix an outage.

## Server-side callbacks

The SDK sends `client_id` on both requests. It equals the token audience, for example `origin:https://app.example`. The provider derives it from the exact callback origin and rejects any supplied mismatch. No registration or secret is needed. The token endpoint returns `id_token`, `token_type` (`Bearer`) and `expires_in`. The `exchangeCode` helper returns the token string.

For a backend-owned redirect, import the helpers from `@hey-stranger/auth`. Use `createPkceBundle()` and save its state, verifier and `safeReturnTo(localPath)` server-side for up to ten minutes. Bind this transaction to a random Secure, HttpOnly, SameSite=Lax cookie. Redirect with `createSignInUrl({ issuer, appOrigin, ...bundle })`.

At `/auth/callback`, match state and path before atomically consuming the transaction, including a matching denial. Use `parseCallback(url, state)`, then `exchangeCode({ issuer, appOrigin, code, verifier })`. Verify the token before creating an app session. Redirect only to the saved local path. For the alternate route pass `callbackPath` to both helpers and as the third argument to `parseCallback`.

Use `Cache-Control: no-store` and `Referrer-Policy: no-referrer` on the callback. Redact authorization headers and callback queries in logs.

## Cloudflare Workers

Use a compatibility date of 2026-12-22 or later, or enable [fetch_redirect_error](https://developers.cloudflare.com/workers/configuration/compatibility-flags/) on older Workers. The SDK rejects redirects during token exchange and live checks. The example above uses Node’s HTTP server. In a Worker use the same verifier inside your fetch handler and store sessions in D1 or your app’s existing store.

## Discovery

Read the [discovery document](/.well-known/openid-configuration) from your configured issuer for the authorization endpoint, token endpoint, public keys and supported claims. Check the returned issuer against your configuration. Hey Stranger uses a public authorization code flow with S256 PKCE and pairwise subjects. Discovery describes that flow. Generic clients that require full OpenID Connect, registration, UserInfo or refresh tokens aren’t supported.

See the [OpenAPI reference](/openapi.json) for request parameters and [session lifetimes](/docs/sessions) for expiry and logout.
