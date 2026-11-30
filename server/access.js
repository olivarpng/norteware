import { HttpError } from "./http.js";

const KEY_TTL_SECONDS = 600;
const keyCache = new Map();

export const clearKeyCache = () => keyCache.clear();

const denied = (message = "Acesso negado.") => new HttpError(401, message);

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

const decodePart = (part) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));

async function loadKeys(env, fetchImpl, now) {
  const url = env.ACCESS_CERTS_URL ?? `https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`;
  const cached = keyCache.get(url);
  if (cached && now - cached.at < KEY_TTL_SECONDS) return cached.keys;

  const response = await fetchImpl(url);
  if (!response.ok) throw new HttpError(502, "Não foi possível conferir o login agora.");

  const { keys } = await response.json();
  keyCache.set(url, { keys, at: now });
  return keys;
}

export async function verifyAccessJwt(token, env, { fetchImpl = fetch, now = Date.now() / 1000 } = {}) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    throw new HttpError(500, "O login do painel ainda não foi configurado no servidor.");
  }

  const parts = String(token ?? "").split(".");
  if (parts.length !== 3 || parts.some((part) => !part)) throw denied();

  let header, payload;
  try {
    header = decodePart(parts[0]);
    payload = decodePart(parts[1]);
  } catch {
    throw denied();
  }
  if (header.alg !== "RS256" || !header.kid) throw denied();

  const jwk = (await loadKeys(env, fetchImpl, now)).find((key) => key.kid === header.kid);
  if (!jwk) throw denied();

  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromBase64Url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw denied();

  const audiences = [payload.aud].flat();
  if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) throw denied();
  if (!audiences.includes(env.ACCESS_AUD)) throw denied();
  if (!(payload.exp > now) || (payload.nbf && payload.nbf > now)) throw denied("Sessão expirada. Recarregue a página.");
  if (typeof payload.email !== "string" || !payload.email) throw denied();

  const allowed = String(env.ALLOWED_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(payload.email.toLowerCase())) throw new HttpError(403, "Este e-mail não tem permissão.");

  return { email: payload.email };
}
