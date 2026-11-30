import { slugify } from "../../../norteware/js/shared/schema.js";
import { fail, guard, json, readJson } from "../../../server/http.js";
import { openRepo } from "../../../server/repo.js";

const MAX_BODY_BYTES = 1_200_000;
const MAX_IMAGE_BYTES = 800_000;
const IMAGE_DIR = "assets/products";

const startsWith = (bytes, signature, offset = 0) => signature.every((value, index) => bytes[offset + index] === value);

export function detectImage(bytes) {
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "webp";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  return null;
}

export const onRequestPost = guard(async ({ request, env, data }) => {
  const body = await readJson(request, MAX_BODY_BYTES);
  if (typeof body.base64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.base64)) return fail(400, "Imagem inválida.");

  const bytes = Uint8Array.from(atob(body.base64), (char) => char.charCodeAt(0));
  if (bytes.length > MAX_IMAGE_BYTES) return fail(413, "Foto grande demais.");

  const extension = detectImage(bytes);
  if (!extension) return fail(400, "Use uma foto em WebP ou JPG.");

  const name = slugify(String(body.name ?? "")) || "peca";
  const webPath = `${IMAGE_DIR}/${name.slice(0, 40)}-${Date.now()}.${extension}`;
  const { repo, path } = openRepo(env);
  await repo.writeFile(path(webPath), body.base64, `Adiciona foto ${name} (${data.user.email})`);

  return json({ path: webPath });
});
