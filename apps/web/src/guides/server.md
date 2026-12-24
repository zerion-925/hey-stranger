# Server verification

Use the server export of the workspace auth package. Configure both origins yourself. Never derive them from a token or an untrusted request header.

```ts
import { createStrangerVerifier } from "@hey-stranger/auth/server"

const config = {
  issuer: "http://localhost:4173",
  appOrigin: "http://localhost:3000",
  callbackPath: "/auth/callback",
}
const verify = createStrangerVerifier(config)

export async function identify(token: string) {
  const { issuer, userId } = await verify(token)
  return { issuer, userId }
}
```

Pass the token from your browser client to this function on the server. Return HTTP 401 when credentials are missing or verification fails. Keep the full verified issuer and subject together as the account key. Your app decides which records that account may access.

The verifier checks the ES256 signature against the issuer’s public keys, audience, issuer, subject, token ID and lifetime. Set `authorizationCheck: "required"` in the verifier options when you need a live approval check.

## Handle the redirect on the server

If your backend owns login, let it handle the entire transaction. Use these helpers from `@hey-stranger/auth` with the configuration above. The example assumes your framework supplies a login store and a session store.

```ts
import {
  createPkceBundle, createSignInUrl, parseCallback, exchangeCode, safeReturnTo
} from "@hey-stranger/auth"

// GET /login
const login = new URL(request.url, config.appOrigin)
const pending = {
  ...await createPkceBundle(),
  returnTo: safeReturnTo(login.searchParams.get("returnTo")),
}
await loginStore.save(request, response, pending, { maxAge: 600 })
response.redirect(createSignInUrl({ ...config, ...pending }))
```

For example, link to `/login?returnTo=/tasks` to return to the task list. Keep the destination in the login store. Never take it from the callback query. To use `/hey-stranger/callback`, change both `config.callbackPath` and the route below.

Bind the pending transaction to a random, Secure, HttpOnly, SameSite=Lax cookie. Keep the verifier on the server. Consume the transaction once, even on denial.

```ts
// GET /auth/callback
const { state, verifier, returnTo } = await loginStore.take(request, response)
const url = new URL(request.url, config.appOrigin)
const code = parseCallback(url, state, config.callbackPath)
const token = await exchangeCode({ ...config, code, verifier })
const account = await identify(token)
await appSessions.create(response, account)
response.redirect(safeReturnTo(returnTo))
```

On any error stop before issuing a session. Set `Cache-Control: no-store` and `Referrer-Policy: no-referrer` on the callback. Redact callback queries and authorization headers in logs. Learn about [session expiry](/docs/sessions).
