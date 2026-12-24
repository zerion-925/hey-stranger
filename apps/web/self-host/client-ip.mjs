import { isIP } from "node:net";

// Only trust a single address overwritten by the operator's loopback proxy.
export function setClientIP(request, peer, trustProxy) {
  const real = trustProxy && request.headers.get("x-real-ip");
  const ip = real && isIP(real) ? real : peer;
  request.headers.set("cf-connecting-ip", ip ?? "local");
}
