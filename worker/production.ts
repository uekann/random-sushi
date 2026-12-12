import { createRemoteJWKSet, jwtVerify } from "jose";
import { handle, type Bindings } from "./service";

interface AccessEnv extends Bindings {
  ACCESS_ISSUER?: string;
  ACCESS_AUD?: string;
}
const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export default {
  async fetch(request: Request, env: AccessEnv) {
    const issuer = env.ACCESS_ISSUER?.replace(/\/$/, "");
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!issuer || !env.ACCESS_AUD || !token)
      return new Response("アクセスが許可されていません。", { status: 403 });
    let subject: string;
    try {
      let jwks = keys.get(issuer);
      if (!jwks) {
        jwks = createRemoteJWKSet(new URL(issuer + "/cdn-cgi/access/certs"));
        keys.set(issuer, jwks);
      }
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: env.ACCESS_AUD,
        algorithms: ["RS256"],
        requiredClaims: ["sub", "exp", "email"],
      });
      if (typeof payload.sub !== "string" || !payload.sub) throw new Error();
      subject = payload.sub;
    } catch {
      return new Response("アクセスが許可されていません。", { status: 403 });
    }
    return handle(request, env, subject, false);
  },
};
