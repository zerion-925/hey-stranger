import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import {
  approval,
  type Config,
  config,
  type VerificationFailure,
} from "./protocol.js";

export class VerificationError extends Error {
  readonly reason: VerificationFailure;
  constructor(reason: VerificationFailure) {
    super(`Identity verification failed (${reason})`);
    this.name = "VerificationError";
    this.reason = reason;
  }
}

function verificationFailure(error: unknown): never {
  if (error instanceof errors.JWTExpired) {
    throw new VerificationError("expired");
  }
  if (
    error instanceof errors.JWTClaimValidationFailed ||
    error instanceof errors.JWTInvalid ||
    error instanceof errors.JWSInvalid ||
    error instanceof errors.JWSSignatureVerificationFailed ||
    error instanceof errors.JOSEAlgNotAllowed ||
    error instanceof errors.JOSENotSupported ||
    error instanceof errors.JWKSNoMatchingKey ||
    error instanceof errors.JWKSMultipleMatchingKeys
  ) {
    throw new VerificationError("invalid_token");
  }
  throw new VerificationError("unavailable");
}

type Options = Config & { authorizationCheck?: "offline" | "required" };
function verifier(options: Options, kind: "human" | "agent" | "delegated") {
  const agent = kind !== "human";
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
    }).catch(verificationFailure);
    if (
      payload.aud !== audience ||
      typeof payload.sub !== "string" ||
      !(kind === "agent" ? agentSubject : humanSubject).test(payload.sub) ||
      (kind === "delegated"
        ? !validActor(payload.act)
        : payload.act !== undefined) ||
      typeof payload.jti !== "string" ||
      !payload.jti ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number" ||
      payload.iat > Date.now() / 1000 + 30 ||
      payload.exp <= payload.iat ||
      payload.exp - payload.iat > 300
    ) {
      throw new VerificationError("invalid_token");
    }
    if (mode === "required") {
      const result = await approval(issuer, token, appOrigin);
      if (result !== "active") {
        throw new VerificationError(result);
      }
      if (payload.exp <= Date.now() / 1000) {
        throw new VerificationError("expired");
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
  const verify = verifier(options, "human");
  return async (token: string) => {
    const { id, ...identity } = await verify(token);
    return { ...identity, userId: id };
  };
}
export function createAgentVerifier(options: Config) {
  const verify = verifier(options, "agent");
  return async (token: string) => {
    const { id, ...identity } = await verify(token);
    return { ...identity, agentId: id };
  };
}

function validActor(actor: unknown): actor is { sub: string } {
  return (
    !!actor &&
    typeof actor === "object" &&
    Object.keys(actor).length === 1 &&
    "sub" in actor &&
    typeof actor.sub === "string" &&
    agentSubject.test(actor.sub)
  );
}

export function createDelegationVerifier(options: Config) {
  const verify = verifier(options, "delegated");
  return async (token: string) => {
    const { id, ...identity } = await verify(token);
    const actor = identity.claims.act;
    if (!validActor(actor)) {
      throw new VerificationError("invalid_token");
    }
    return { ...identity, agentId: actor.sub, userId: id };
  };
}
