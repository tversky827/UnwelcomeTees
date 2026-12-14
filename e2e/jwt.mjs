import { createHmac } from "node:crypto";
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
export function signJwt(payload, secret) {
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64(payload);
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}
export const JWT_SECRET = "e2e-super-secret-jwt-token-with-at-least-32-characters";
const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600;
export const ANON_KEY = signJwt({ role: "anon", iss: "supabase", exp }, JWT_SECRET);
export const SERVICE_KEY = signJwt({ role: "service_role", iss: "supabase", exp }, JWT_SECRET);
