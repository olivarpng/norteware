import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { clearKeyCache, verifyAccessJwt } from "./access.js";
import { AUD, goodClaims, makeIssuer, nowSeconds, TEAM, b64url } from "./helpers.test-util.js";

const env = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ACCESS_CERTS_URL: "https://certs.test/keys" };
let issuer;
let calls;

beforeEach(async () => {
  clearKeyCache();
  issuer = await makeIssuer();
  calls = 0;
});

const certs = () => async () => {
  calls += 1;
  return new Response(JSON.stringify({ keys: [issuer.jwk] }));
};
const verify = (token, overrides = {}) => verifyAccessJwt(token, { ...env, ...overrides }, { fetchImpl: certs() });
const rejects = (promise, status) => assert.rejects(promise, (error) => error.status === status);

test("aceita um token válido e devolve o e-mail", async () => {
  assert.deepEqual(await verify(await issuer.sign(goodClaims())), { email: "dono@loja.com" });
});

test("as chaves da Cloudflare ficam em cache", async () => {
  const token = await issuer.sign(goodClaims());
  await verify(token);
  await verify(token);
  assert.equal(calls, 1);
});

test("recusa token ausente, malformado ou com partes vazias", async () => {
  for (const token of [undefined, "", "abc", "a.b", "a.b.c.d", "..", "a..c"]) await rejects(verify(token), 401);
});

test("recusa assinatura adulterada", async () => {
  const [head, , signature] = (await issuer.sign(goodClaims())).split(".");
  const forged = `${head}.${b64url(JSON.stringify(goodClaims({ email: "invasor@x.com" })))}.${signature}`;
  await rejects(verify(forged), 401);
});

test("recusa token assinado por outra chave", async () => {
  const other = await makeIssuer("chave-1");
  await rejects(verify(await other.sign(goodClaims())), 401);
});

test("recusa algoritmos que não sejam RS256 (none, HS256)", async () => {
  await rejects(verify(await issuer.sign(goodClaims(), { alg: "none" })), 401);
  await rejects(verify(await issuer.sign(goodClaims(), { alg: "HS256" })), 401);
  await rejects(verify(`${b64url('{"alg":"none"}')}.${b64url(JSON.stringify(goodClaims()))}.x`), 401);
});

test("recusa chave desconhecida (kid)", async () => {
  await rejects(verify(await issuer.sign(goodClaims(), { kid: "outra" })), 401);
});

test("recusa emissor, público (aud) ou validade errados", async () => {
  await rejects(verify(await issuer.sign(goodClaims({ iss: "https://outro.cloudflareaccess.com" }))), 401);
  await rejects(verify(await issuer.sign(goodClaims({ aud: ["outro-app"] }))), 401);
  await rejects(verify(await issuer.sign(goodClaims({ exp: nowSeconds() - 1 }))), 401);
  await rejects(verify(await issuer.sign(goodClaims({ nbf: nowSeconds() + 3600 }))), 401);
  await rejects(verify(await issuer.sign(goodClaims({ email: undefined }))), 401);
});

test("lista de e-mails permitidos (opcional) barra quem não está nela", async () => {
  const token = await issuer.sign(goodClaims());
  await verify(token, { ALLOWED_EMAILS: "Dono@Loja.com, outro@x.com" });
  await rejects(verify(token, { ALLOWED_EMAILS: "outro@x.com" }), 403);
});

test("sem configuração o acesso fica fechado (nunca aberto)", async () => {
  const token = await issuer.sign(goodClaims());
  await rejects(verifyAccessJwt(token, { ACCESS_CERTS_URL: env.ACCESS_CERTS_URL }, { fetchImpl: certs() }), 500);
  await rejects(verifyAccessJwt(token, { ACCESS_TEAM_DOMAIN: TEAM }, { fetchImpl: certs() }), 500);
});

test("se não der para buscar as chaves, recusa", async () => {
  await rejects(verifyAccessJwt(await issuer.sign(goodClaims()), env, { fetchImpl: async () => new Response("erro", { status: 500 }) }), 502);
});
