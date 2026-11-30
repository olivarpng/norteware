export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: HEADERS });
export const fail = (status, message) => json({ error: message }, status);

export async function readJson(request, maxBytes) {
  if (!(request.headers.get("Content-Type") ?? "").startsWith("application/json")) {
    throw new HttpError(415, "Envie os dados como JSON.");
  }
  if (Number(request.headers.get("Content-Length") ?? 0) > maxBytes) throw new HttpError(413, "Arquivo grande demais.");

  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw new HttpError(413, "Arquivo grande demais.");

  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "JSON inválido.");
  }
}

export const isSameOrigin = (request) => request.headers.get("Origin") === new URL(request.url).origin;

export function guard(handler) {
  return async (context) => {
    try {
      return await handler(context);
    } catch (error) {
      if (error instanceof HttpError) return fail(error.status, error.message);
      return fail(500, "Algo deu errado no servidor. Tente de novo em instantes.");
    }
  };
}
