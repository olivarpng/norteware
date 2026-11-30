import { verifyAccessJwt } from "../../../server/access.js";
import { fail, guard, isSameOrigin } from "../../../server/http.js";

export const onRequest = guard(async (context) => {
  const { request, env } = context;

  context.data.user = await verifyAccessJwt(request.headers.get("Cf-Access-Jwt-Assertion"), env);

  if (!["GET", "HEAD"].includes(request.method) && !isSameOrigin(request)) {
    return fail(403, "Origem não permitida.");
  }
  return context.next();
});
