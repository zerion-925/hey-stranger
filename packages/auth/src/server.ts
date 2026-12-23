import { createRemoteJWKSet, jwtVerify } from "jose";
import { type Config, config } from "./protocol.js";

export function createStrangerVerifier(
  options: Config & { authorizationCheck?: "offline" | "required" }
) {
  const { issuer, audience, appOrigin } = config(options);
  const keys = createRemoteJWKSet(new URL("/.well-known/jwks.json", issuer), {
    timeoutDuration: 5000,
  });
  const mode = options.authorizationCheck ?? "offline";
  if (mode !== "offline" && mode !== "required") {
    throw new Error("Unknown verification mode");
  }
  return async function verify(token: string) {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["ES256"],
      audience,
      issuer,
      requiredClaims: ["iat", "exp", "sub", "jti"],
    });
    if (
      payload.aud !== audience ||
      typeof payload.sub !== "string" ||
      !payload.sub ||
      typeof payload.jti !== "string" ||
      !payload.jti ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number" ||
      payload.iat > Date.now() / 1000 + 30 ||
      payload.exp <= payload.iat ||
      payload.exp - payload.iat > 300
    ) {
      throw new Error("Invalid claims");
    }
    if (mode === "required") {
      const r = await fetch(`${issuer}/session/check`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}`, Origin: appOrigin },
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (
        r.status !== 200 ||
        ((await r.json()) as { status: string }).status !== "active" ||
        payload.exp <= Date.now() / 1000
      ) {
        throw new Error("Authorization unavailable or revoked");
      }
    }
    return {
      claims: payload,
      expiresAt: payload.exp,
      issuer,
      userId: payload.sub,
    };
  };
}
