import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

test("an additional store is imported, classified, saved in D1 and used when starting a table", async (t) => {
  const card = (key, name) =>
    `<div class="menu-item" data-target="${key}"><div class="menu-item__name">${name}</div><div class="menu-item__price">230円(税込)</div></div>`;
  const group = (cards) => '<div class="menu-items">' + cards + "</div>";
  const html =
    '<h1 class="commonPageHeading">試験店のメニュー</h1>' +
    ["フェア商品", "にぎり", "ドリンク", "お持ち帰りメニュー"]
      .map((name) => '<div class="category-tab__item">' + name + "</div>")
      .join("") +
    group(card("1", "テストにぎり")) +
    group(card("1", "テストにぎり")) +
    group(card("2", "テストの日本酒")) +
    group(card("3", "持ち帰りセット"));
  const { outputFiles } = await build({
    entryPoints: ["worker/local.ts"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: outputFiles[0].text,
      compatibilityDate: "2026-01-01",
      d1Databases: ["DB"],
      outboundService: (req) => {
        assert.equal(
          req.url,
          "https://www.akindo-sushiro.co.jp/menu/menu_detail/?s_id=123",
        );
        return new Response(html, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      },
    }),
  );
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of ["0001_sessions.sql", "0002_store_menus.sql"])
    await db.prepare(await readFile("migrations/" + file, "utf8")).run();
  const post = (url, data) =>
    mf.dispatchFetch("http://localhost" + url, {
      method: "POST",
      headers: {
        Origin: "http://localhost",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  assert.deepEqual(
    await (await post("/api/stores", { storeId: "123" })).json(),
    { needsCategories: ["テストの日本酒"] },
  );
  const result = await post("/api/stores", {
    storeId: "123",
    categories: { テストの日本酒: "alcohol" },
  });
  assert.equal(result.status, 200);
  assert.equal((await result.json()).count, 2);
  const start = await post("/api/sessions", { name: "幹事", storeId: "123" });
  assert.equal(start.status, 201);
  const session = await start.json();
  assert.equal(session.store.name, "試験店");
  assert.deepEqual(
    session.items.map((i) => i.category),
    ["nigiri", "alcohol"],
  );
  assert.equal(session.weights.alcohol, 0);
});
