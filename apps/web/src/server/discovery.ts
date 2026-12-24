export function discovery(issuer: string) {
  return {
    authorization_endpoint: `${issuer}/authorize`,
    claims_supported: [
      "iss",
      "sub",
      "aud",
      "iat",
      "exp",
      "jti",
      "grant",
      "name",
      "act",
    ],
    code_challenge_methods_supported: ["S256"],
    grant_types_supported: ["authorization_code"],
    id_token_signing_alg_values_supported: ["ES256"],
    issuer,
    jwks_uri: `${issuer}/.well-known/jwks.json`,
    response_types_supported: ["code"],
    subject_types_supported: ["pairwise"],
    token_endpoint: `${issuer}/token`,
    token_endpoint_auth_methods_supported: ["none"],
  };
}
