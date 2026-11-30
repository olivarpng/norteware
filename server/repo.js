import { createRepo } from "./github.js";
import { HttpError } from "./http.js";

export function openRepo(env, fetchImpl = fetch) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) throw new HttpError(500, "O servidor ainda não está ligado ao repositório.");

  const root = env.SITE_ROOT ?? "norteware";
  return {
    repo: createRepo({ token: env.GITHUB_TOKEN, repo: env.GITHUB_REPO, branch: env.GITHUB_BRANCH ?? "main", fetchImpl }),
    path: (file) => [root, file].filter(Boolean).join("/"),
  };
}
