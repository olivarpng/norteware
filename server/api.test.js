import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { clearKeyCache } from "./access.js";
import { decodeBase64, encodeBase64 } from "./base64.js";
import { AUD, goodClaims, makeIssuer, TEAM } from "./helpers.test-util.js";
import { onRequest as middleware } from "../functions/api/admin/_middleware.js";
import { onRequestGet as getCatalog, onRequestPut as putCatalog } from "../functions/api/admin/catalog.js";
import { onRequestPost as postImage } from "../functions/api/admin/image.js";

const ORIGIN = "https://loja.com";
const env = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ACCESS_CERTS_URL: "https://certs.test/keys", GITHUB_TOKEN: "segredo", GITHUB_REPO: "dono/loja", GITHUB_BRANCH: "main" };
const realFetch = globalThis.fetch;
let issuer, github, token;

beforeEach(async () => {
  clearKeyCache();
  issuer = await makeIssuer();
  token = await issuer.sign(goodClaims());
  github = { writes: [], status: 200, file: { drop: { edition: "01" }, products: [] } };
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).startsWith("https://certs.test")) return new Response(JSON.stringify({ keys: [issuer.jwk] }));
    if (options.method === "PUT") {
      github.writes.push({ url: String(url), headers: options.headers, body: JSON.parse(options.body) });
      return new Response(JSON.stringify({ content: { sha: "novo-sha" } }), { status: github.status });
    }
    return new Response(JSON.stringify({ content: encodeBase64(JSON.stringify(github.file)), sha: "sha-atual" }));
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

const request = (method, path, { body, headers = {} } = {}) =>
  new Request(`${ORIGIN}${path}`, { method, headers: { "Cf-Access-Jwt-Assertion": token, ...(body ? { "Content-Type": "application/json", Origin: ORIGIN } : {}), ...headers }, body: body && JSON.stringify(body) });
const ctx = (req, extra = {}) => ({ request: req, env, data: { user: { email: "dono@loja.com" } }, next: async () => new Response("ok"), ...extra });
const pngLike = (bytes) => Buffer.from(bytes).toString("base64");
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3];

test("middleware: sem login, 401; com login válido, passa", async () => {
  const semLogin = await middleware({ ...ctx(request("GET", "/api/admin/catalog", { headers: { "Cf-Access-Jwt-Assertion": "" } })), data: {} });
  assert.equal(semLogin.status, 401);

  const data = {};
  const ok = await middleware({ ...ctx(request("GET", "/api/admin/catalog")), data });
  assert.equal(ok.status, 200);
  assert.equal(data.user.email, "dono@loja.com");
});

test("middleware: gravação vinda de outro site é barrada (CSRF)", async () => {
  const evil = request("PUT", "/api/admin/catalog", { body: {}, headers: { Origin: "https://evil.com" } });
  assert.equal((await middleware({ ...ctx(evil), data: {} })).status, 403);

  const semOrigem = new Request(`${ORIGIN}/api/admin/catalog`, { method: "PUT", headers: { "Cf-Access-Jwt-Assertion": token, "Content-Type": "application/json" }, body: "{}" });
  assert.equal((await middleware({ ...ctx(semOrigem), data: {} })).status, 403);
});

test("GET do catálogo devolve dados limpos, a versão e o e-mail", async () => {
  github.file = { products: [{ name: "Camiseta", image: "javascript:alert(1)", sizes: { P: 2 } }] };
  const body = await (await getCatalog(ctx(request("GET", "/api/admin/catalog")))).json();
  assert.equal(body.sha, "sha-atual");
  assert.equal(body.user, "dono@loja.com");
  assert.equal(body.catalog.products[0].image, "");
});

test("PUT grava o catálogo limpo, com a versão e o autor no commit", async () => {
  const catalog = { store: { whatsapp: "5517991427518" }, drop: { edition: "02" }, products: [{ id: "a", name: "Vans", hack: "<script>", sizes: { 41: 2 } }] };
  const response = await putCatalog(ctx(request("PUT", "/api/admin/catalog", { body: { catalog, sha: "sha-atual" } })));

  assert.equal(response.status, 200);
  assert.equal((await response.json()).sha, "novo-sha");
  const [write] = github.writes;
  assert.match(write.url, /repos\/dono\/loja\/contents\/norteware\/data\/products\.json$/);
  assert.equal(write.headers.Authorization, "Bearer segredo");
  assert.equal(write.body.sha, "sha-atual");
  assert.match(write.body.message, /dono@loja\.com/);
  const saved = JSON.parse(decodeBase64(write.body.content));
  assert.equal("hack" in saved.products[0], false);
  assert.equal(saved.drop.edition, "02");
});

test("PUT recusa dados inválidos, sem versão ou em formato errado", async () => {
  const invalid = { store: { whatsapp: "1" }, products: [{ id: "a", name: "" }] };
  assert.equal((await putCatalog(ctx(request("PUT", "/api/admin/catalog", { body: { catalog: { ...invalid, store: { whatsapp: "5517991427518" } }, sha: "x" } })))).status, 400);
  assert.equal((await putCatalog(ctx(request("PUT", "/api/admin/catalog", { body: { catalog: {} } })))).status, 400);

  const texto = new Request(`${ORIGIN}/api/admin/catalog`, { method: "PUT", headers: { "Content-Type": "text/plain", Origin: ORIGIN }, body: "x" });
  assert.equal((await putCatalog(ctx(texto))).status, 415);

  const gigante = request("PUT", "/api/admin/catalog", { body: { catalog: { products: [{ name: "x".repeat(300_000) }] }, sha: "x" } });
  assert.equal((await putCatalog(ctx(gigante))).status, 413);
  assert.equal(github.writes.length, 0);
});

test("conflito de versão no GitHub vira 409 com mensagem clara", async () => {
  github.status = 409;
  const response = await putCatalog(ctx(request("PUT", "/api/admin/catalog", { body: { catalog: {}, sha: "velho" } })));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /mudou enquanto/);
});

test("erros internos nunca vazam a chave do GitHub", async () => {
  globalThis.fetch = async () => { throw new Error("falha com segredo"); };
  const response = await getCatalog(ctx(request("GET", "/api/admin/catalog")));
  assert.equal(response.status, 500);
  assert.ok(!(await response.text()).includes("segredo"));
});

test("sem chave do GitHub no servidor, nada é gravado", async () => {
  const response = await putCatalog({ ...ctx(request("PUT", "/api/admin/catalog", { body: { catalog: {}, sha: "x" } })), env: { ...env, GITHUB_TOKEN: "" } });
  assert.equal(response.status, 500);
});

test("foto: aceita WebP e JPG pelo conteúdo, com nome limpo", async () => {
  const response = await postImage(ctx(request("POST", "/api/admin/image", { body: { name: "Calça Cargo / ../x", base64: pngLike(WEBP) } })));
  const { path } = await response.json();
  assert.match(path, /^assets\/products\/calca-cargo-x-\d+\.webp$/);
  assert.match(github.writes[0].url, /contents\/norteware\/assets\/products\//);

  const jpg = await postImage(ctx(request("POST", "/api/admin/image", { body: { name: "a", base64: pngLike([0xff, 0xd8, 0xff, 0xe0, 1]) } })));
  assert.match((await jpg.json()).path, /\.jpg$/);
});

test("foto: recusa o que não é imagem, base64 inválido e arquivos grandes", async () => {
  const send = (base64, name = "x") => postImage(ctx(request("POST", "/api/admin/image", { body: { name, base64 } })));
  assert.equal((await send(btoa("<script>alert(1)</script>"))).status, 400);
  assert.equal((await send(pngLike([0x50, 0x4b, 3, 4]))).status, 400);
  assert.equal((await send("não é base64!!")).status, 400);
  assert.equal((await send(pngLike([...WEBP, ...new Array(850_000).fill(1)]))).status, 413);
  assert.equal(github.writes.length, 0);
});
