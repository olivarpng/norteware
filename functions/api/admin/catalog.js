import { normalizeCatalog, validateCatalog } from "../../../norteware/js/shared/schema.js";
import { fail, guard, json, readJson } from "../../../server/http.js";
import { openRepo } from "../../../server/repo.js";

const DATA_FILE = "data/products.json";
const MAX_BYTES = 200_000;

export const onRequestGet = guard(async ({ env, data }) => {
  const { repo, path } = openRepo(env);
  const file = await repo.read(path(DATA_FILE));
  return json({ catalog: normalizeCatalog(JSON.parse(file.text)), sha: file.sha, user: data.user.email });
});

export const onRequestPut = guard(async ({ request, env, data }) => {
  const body = await readJson(request, MAX_BYTES);
  if (typeof body.sha !== "string" || !body.sha) return fail(400, "Versão do catálogo ausente. Recarregue a página.");

  const catalog = normalizeCatalog(body.catalog);
  const errors = validateCatalog(catalog);
  if (errors.length) return fail(400, errors.join(" "));

  const { repo, path } = openRepo(env);
  const sha = await repo.write(path(DATA_FILE), `${JSON.stringify(catalog, null, 2)}\n`, body.sha, `Atualiza catálogo pelo painel (${data.user.email})`);
  return json({ sha });
});
