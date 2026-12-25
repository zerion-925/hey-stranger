export function callbackOrigin(redirect: unknown, clientId?: unknown) {
  if (typeof redirect !== "string" || !URL.canParse(redirect)) {
    return null;
  }
  const url = new URL(redirect);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) {
    return null;
  }
  if (
    redirect !== `${url.origin}/auth/callback` &&
    redirect !== `${url.origin}/hey-stranger/callback`
  ) {
    return null;
  }
  if (clientId !== undefined && clientId !== `origin:${url.origin}`) {
    return null;
  }
  return url.origin;
}
