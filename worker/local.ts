// Only wrangler.local.jsonc imports this entry point. The browser cookie represents a mock Access identity.
import { handle, type Bindings } from "./service";
export default {
  async fetch(request: Request, env: Bindings) {
    const url = new URL(request.url);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      return new Response("Local preview only", { status: 403 });
    const existing = request.headers
      .get("Cookie")
      ?.match(/(?:^|;\s*)sushibiki_local=([0-9a-f-]{36})(?:;|$)/)?.[1];
    const identity = existing ?? crypto.randomUUID();
    const result = await handle(request, env, identity, true);
    // The app loads the lobby when it opens. Renew the same identity on that visit.
    if (existing && url.pathname !== "/api/lobby") return result;
    const response = new Response(result.body, result);
    response.headers.append(
      "Set-Cookie",
      "sushibiki_local=" +
        identity +
        "; HttpOnly; Path=/; SameSite=Lax; Max-Age=31536000",
    );
    return response;
  },
};
