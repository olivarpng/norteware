export const b64url = (input) => {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export async function makeIssuer(kid = "chave-1") {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid, alg: "RS256", use: "sig" };

  async function sign(claims = {}, header = {}) {
    const head = b64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT", ...header }));
    const body = b64url(JSON.stringify(claims));
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
    return `${head}.${body}.${b64url(signature)}`;
  }
  return { jwk, sign };
}

export const TEAM = "norte.cloudflareaccess.com";
export const AUD = "aud-do-painel";
export const nowSeconds = () => Math.floor(Date.now() / 1000);
export const goodClaims = (extra = {}) => ({ iss: `https://${TEAM}`, aud: [AUD], email: "dono@loja.com", exp: nowSeconds() + 600, ...extra });
