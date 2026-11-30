import { decodeBase64, encodeBase64 } from "./base64.js";
import { HttpError } from "./http.js";

const MESSAGES = {
  401: [502, "A chave do GitHub no servidor expirou. Avise o desenvolvedor."],
  403: [502, "A chave do GitHub no servidor não tem permissão. Avise o desenvolvedor."],
  404: [502, "Repositório ou arquivo não encontrado. Avise o desenvolvedor."],
  409: [409, "O catálogo mudou enquanto você editava. Recarregue a página e refaça a alteração."],
  422: [409, "O catálogo mudou enquanto você editava. Recarregue a página e refaça a alteração."],
};

export function createRepo({ token, repo, branch = "main", fetchImpl = fetch }) {
  const endpoint = (path) => `https://api.github.com/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;

  async function call(url, options = {}) {
    const response = await fetchImpl(url, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "norteware-painel",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!response.ok) {
      const [status, message] = MESSAGES[response.status] ?? [502, "Não foi possível falar com o repositório. Tente de novo."];
      throw new HttpError(status, message);
    }
    return response.json();
  }

  const put = (path, body) => call(endpoint(path), { method: "PUT", body: JSON.stringify({ ...body, branch }) });

  return {
    async read(path) {
      const file = await call(`${endpoint(path)}?ref=${encodeURIComponent(branch)}`);
      return { text: decodeBase64(file.content), sha: file.sha };
    },
    async write(path, text, sha, message) {
      const result = await put(path, { message, sha, content: encodeBase64(text) });
      return result.content.sha;
    },
    async writeFile(path, base64, message) {
      await put(path, { message, content: base64 });
    },
  };
}
