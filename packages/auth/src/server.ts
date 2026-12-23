import { createRemoteJWKSet, jwtVerify } from "jose";
import { type Config, config } from "./protocol.js";

type Options = Config & { authorizationCheck?: "offline" | "required" };
function verifier(options: Options, agent: boolean) {
  const { issuer, audience: target, appOrigin } = config(options);
  const audience = agent ? `agent:${target}` : target;
  const keys = createRemoteJWKSet(new URL("/.well-known/jwks.json", issuer), {
    timeoutDuration: 5000,
  });
  const mode = agent ? "required" : (options.authorizationCheck ?? "offline");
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
      !(agent ? agentSubject : humanSubject).test(payload.sub) ||
      payload.act !== undefined ||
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
      id: payload.sub,
      issuer,
    };
  };
}

const humanSubject = /^human:[A-Za-z0-9_-]+$/u;
const agentSubject = /^agent:[A-Za-z0-9_-]+$/u;

export function createStrangerVerifier(options: Options) {
  const verify = verifier(options, false);
  return async (token: string) => {
    const { id, ...identity } = await verify(token);
    return { ...identity, userId: id };
  };
}
export function createAgentVerifier(options: Config) {
  const verify = verifier(options, true);
  return async (token: string) => {
    const { id, ...identity } = await verify(token);
    return { ...identity, agentId: id };
  };
}
