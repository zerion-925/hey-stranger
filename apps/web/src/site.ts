export const repository = "https://github.com/zerion-925/hey-stranger";
export const docs = "/docs";
export const introduction = {
  explanation: "Each app gets a different ID for you.",
  headline: "Hey, stranger.",
  summary: "An identity provider that doesn’t need to know your identity.",
};
export const agents = {
  description:
    "Send this prompt to your agent. It’ll return a private claim link.",
  headline: "Hey, agent.",
};

export function agentPrompt(issuer: string) {
  return `Install the Hey Stranger skill with npx skills add zerion-925/hey-stranger --skill hey-stranger -g. Use ${issuer} as the issuer. Create or reuse your independent agent profile, keep the key private on this device and send me the claim link and fingerprint privately. Leave the passkey confirmation to me. Do not request delegation.`;
}
