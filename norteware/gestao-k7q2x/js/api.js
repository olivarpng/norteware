const BASE = "/api/admin";

const SESSION_MESSAGE = "Sua sessão expirou. Recarregue a página para entrar de novo.";
const STATUS_MESSAGES = {
  401: SESSION_MESSAGE,
  403: "Este e-mail não tem permissão para usar o painel.",
  413: "O arquivo é grande demais.",
};

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      redirect: "manual",
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Sem conexão com o servidor. Verifique a internet e tente de novo.", 0);
  }

  if (response.type === "opaqueredirect") throw new ApiError(SESSION_MESSAGE, 401);

  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error ?? STATUS_MESSAGES[response.status] ?? "Não foi possível concluir. Tente de novo.", response.status);
  return data;
}

export const api = {
  loadCatalog: () => request("/catalog"),
  saveCatalog: (catalog, sha) => request("/catalog", { method: "PUT", body: { catalog, sha } }),
  uploadImage: (name, base64) => request("/image", { method: "POST", body: { name, base64 } }),
};
