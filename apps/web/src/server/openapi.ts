import { discovery } from "./discovery";

const string = { type: "string" };
function object(properties: Record<string, unknown>) {
  return { properties, required: Object.keys(properties), type: "object" };
}
const json = (schema: object) => ({ "application/json": { schema } });
const clientId = {
  description:
    "Derived from the exact redirect origin, e.g. origin:https://app.example. Supplied values must match.",
  type: "string",
};
const tokenFields = {
  expires_in: { maximum: 300, minimum: 1, type: "integer" },
  id_token: string,
};
const token = object(tokenFields);
const rejected = { description: "Request rejected" };
const agentErrors = {
  400: rejected,
  413: { description: "Request exceeds 8192 bytes" },
  429: { description: "Try again later" },
};

export function openApi(issuer: string) {
  return {
    components: {
      securitySchemes: {
        bearer: { bearerFormat: "JWT", scheme: "bearer", type: "http" },
      },
    },
    info: { title: "Hey Stranger public API", version: "0.1.0" },
    openapi: "3.1.0",
    paths: {
      "/.well-known/jwks.json": {
        get: {
          operationId: "signingKeys",
          responses: {
            200: {
              content: json(
                object({ keys: { items: { type: "object" }, type: "array" } })
              ),
              description: "Public JWKS",
            },
            400: rejected,
          },
          summary: "Get public verification keys",
        },
      },
      "/.well-known/openid-configuration": {
        get: {
          operationId: "discovery",
          responses: {
            200: {
              content: json({ const: discovery(issuer), type: "object" }),
              description: "Provider metadata",
            },
            400: rejected,
          },
          summary:
            "Discover the issuer, endpoints and supported token features",
        },
      },
      "/agent/challenge": {
        post: {
          description:
            "Send both agent requests from a trusted process without an Origin header or cookies.",
          operationId: "agentChallenge",
          requestBody: { content: json(object({})), required: true },
          responses: {
            200: {
              content: json(object({ nonce: string })),
              description: "Fresh nonce",
            },
            ...agentErrors,
          },
          summary: "Request a one-use nonce valid for 60 seconds",
        },
      },
      "/agent/prove": {
        post: {
          description: `Use the skill helper. Sign an ES256 JWT with typ hey-stranger-proof+jwt and a public P-256 jwk in the protected header. Set aud to ${issuer}/agent/prove, jti to the nonce, iat to current Unix seconds and exp to iat + 60. Set action to register (include label of 1–60 characters), claim, prepare-key (use the replacement key), sign-in or delegate (include the exact app origin as origin for either sign-in mode). Never send private keys. Omit the Origin header.`,
          operationId: "proveAgent",
          requestBody: {
            content: json(object({ proof: string })),
            required: true,
          },
          responses: {
            200: {
              content: json({
                oneOf: [
                  {
                    ...object({ fingerprint: string }),
                    additionalProperties: false,
                  },
                  object({
                    fingerprint: string,
                    url: { format: "uri", type: "string" },
                  }),
                  object({ code: string, fingerprint: string }),
                  token,
                ],
              }),
              description:
                "Registration fingerprint, private five-minute claim URL or replacement code, or app identity token",
            },
            ...agentErrors,
          },
          summary: "Submit a signed agent action",
        },
      },
      "/authorize": {
        get: {
          description:
            "Use an exact HTTPS app origin (HTTP allowed on loopback) followed by /auth/callback or /hey-stranger/callback. After approval the browser returns with code and state, or error and state on denial.",
          operationId: "authorize",
          parameters: [
            { in: "query", name: "client_id", schema: clientId },
            {
              in: "query",
              name: "redirect_uri",
              required: true,
              schema: { format: "uri", type: "string" },
            },
            {
              in: "query",
              name: "state",
              required: true,
              schema: { maxLength: 512, minLength: 16, type: "string" },
            },
            {
              in: "query",
              name: "code_challenge",
              required: true,
              schema: { pattern: "^[A-Za-z0-9_-]{43}$", type: "string" },
            },
            {
              in: "query",
              name: "code_challenge_method",
              required: true,
              schema: { const: "S256" },
            },
            { in: "query", name: "scope", schema: { enum: ["", "name"] } },
          ],
          responses: {
            200: {
              content: { "text/html": { schema: string } },
              description: "Interactive sign-in",
            },
          },
          summary: "Open the passkey sign-in page in a browser",
        },
      },
      "/session/check": {
        post: {
          operationId: "checkSession",
          parameters: [
            {
              description: "Exact app origin",
              in: "header",
              name: "Origin",
              required: true,
              schema: string,
            },
          ],
          responses: {
            200: {
              content: json(object({ status: { const: "active" } })),
              description: "Active",
            },
            400: rejected,
            401: {
              content: json(
                object({
                  reason: { enum: ["invalid_token", "expired", "revoked"] },
                  status: { const: "login_required" },
                })
              ),
              description: "Approval missing or token invalid",
            },
          },
          security: [{ bearer: [] }],
          summary: "Check live approval for the app and bearer token",
        },
      },
      "/token": {
        post: {
          operationId: "exchangeCode",
          requestBody: {
            content: {
              "application/x-www-form-urlencoded": {
                schema: {
                  properties: {
                    client_id: clientId,
                    code: string,
                    code_verifier: string,
                    grant_type: { const: "authorization_code" },
                    redirect_uri: { format: "uri", type: "string" },
                  },
                  required: [
                    "code",
                    "code_verifier",
                    "grant_type",
                    "redirect_uri",
                  ],
                  type: "object",
                },
              },
            },
            required: true,
          },
          responses: {
            200: {
              content: json(
                object({ ...tokenFields, token_type: { const: "Bearer" } })
              ),
              description: "App identity token",
            },
            400: rejected,
          },
          summary: "Exchange a single-use human authorization code with PKCE",
        },
      },
    },
    servers: [{ url: issuer }],
  };
}
