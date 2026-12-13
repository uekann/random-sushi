import test from "node:test";
import { officialMenu } from "./menu-fixture.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { generateKeyPair, exportJWK, SignJWT } from "jose";

test("production Worker protects pages, assets and API using signed Access identity", async (t) => {
  const { outputFiles } = await build({
    entryPoints: ["worker/production.ts"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
  });
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const issuer = "https://team.example.test";
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: outputFiles[0].text,
      compatibilityDate: "2026-01-01",
      bindings: { ACCESS_ISSUER: issuer, ACCESS_AUD: "sushi-app" },
      d1Databases: ["DB"],
      serviceBindings: { ASSETS: () => new Response("private asset") },
      outboundService: async (req) => {
        if (new URL(req.url).hostname === "www.akindo-sushiro.co.jp")
          return officialMenu(req);
        assert.equal(req.url, issuer + "/cdn-cgi/access/certs");
        return Response.json({
          keys: [
            { ...(await exportJWK(publicKey)), kid: "test", alg: "RS256" },
          ],
        });
      },
    }),
  );
  t.after(() => mf.dispose());
  const send = (path, token) =>
    mf.dispatchFetch("https://sushi.example.test" + path, {
      headers: {
        ...(token ? { "Cf-Access-Jwt-Assertion": token } : {}),
        Cookie: "sushibiki_local=00000000-0000-4000-8000-000000000001",
      },
    });
  for (const path of ["/", "/store-directory.json", "/api/lobby"])
    assert.equal((await send(path)).status, 403);
  const sign = (aud, expiry) =>
    new SignJWT({ email: "friend@example.test" })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer(issuer)
      .setSubject("friend")
      .setAudience(aud)
      .setExpirationTime(expiry)
      .sign(privateKey);
  assert.equal((await send("/", await sign("another-app", "5m"))).status, 403);
  assert.equal((await send("/", await sign("sushi-app", 10))).status, 403);
  const response = await send("/", await sign("sushi-app", "5m"));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "private asset");

  const db = await mf.getD1Database("DB");
  for (const file of ["0001_sessions.sql", "0002_store_menus.sql"])
    await db.prepare(await readFile("migrations/" + file, "utf8")).run();
  const created = await mf.dispatchFetch(
    "https://sushi.example.test/api/sessions",
    {
      method: "POST",
      headers: {
        Origin: "https://sushi.example.test",
        "Content-Type": "application/json",
        "Cf-Access-Jwt-Assertion": await sign("sushi-app", "5m"),
      },
      body: JSON.stringify({ name: "はな", storeId: "456" }),
    },
  );
  assert.equal(created.status, 201);
  const session = await created.json();
  const renewed = await sign("sushi-app", "10m");
  const lobby = await (await send("/api/lobby", renewed)).json();
  assert.equal(lobby.recent[0].memberName, "はな");
  const resumed = await (
    await send("/api/sessions/" + session.id, renewed)
  ).json();
  assert.equal(resumed.me, session.me);
  assert.equal(resumed.members.length, 1);
});
