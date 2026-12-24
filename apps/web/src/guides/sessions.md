# Sessions and revocation

A provider sign-in, an identity token and your app’s own session have different lifetimes.

## Provider sign-in

A provider session lasts up to 30 days. If consent is still valid, a new redirect can finish without another prompt. The single-use authorization code expires after two minutes and requires the matching PKCE verifier.

## Identity token

The browser client stores a five-minute identity token in the current tab. There is no refresh token. Start sign-in again when another identity token is needed.

Offline verification can accept an already issued token until it expires. To check whether the app is still connected, enable the [server verifier’s online check](/docs/server). It fails closed when the check is unavailable. A current connection does not prove that a provider session is still open.

## App session

Your backend can create its own session after verification. Rotate the session ID at login. Use a Secure, HttpOnly cookie with an appropriate SameSite setting and protect state-changing requests against CSRF. Enforce expiry on your server.

Sign-out in the browser clears the SDK’s local state. End your app’s own session separately. Disconnecting or deleting a provider account cannot clear an independent app cookie.

## Check app approval

`await auth.checkSession()` returns true only for an active approval. For a detailed result call `await auth.checkSessionStatus()`. It returns `active`, `signed-out`, `expired`, `invalid_token`, `revoked` or `unavailable`. A definite rejection clears the local identity. An outage leaves it available for retry. The last check is a historical result. Use the current identity status for local expiry and verify protected requests on the server.

To check when the window regains focus, call `const stop = auth.startSessionMonitor()` and call `stop()` on cleanup. The hosted script accepts `data-check-on-focus="true"`. React accepts `useStranger(issuer, { checkOnFocus: true })` and returns `checkSession`, `checkSessionStatus` and `lastCheck`. Monitoring does not refresh tokens or revoke independent app sessions.
