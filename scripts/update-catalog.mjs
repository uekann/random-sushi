// Rebuild the offline starter menus with the same HTMLRewriter used by the app.
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

const ids = process.argv.slice(2);
if (!ids.length || ids.some((id) => !/^\d{1,6}$/.test(id)))
  throw new Error("使い方: npm run menu:update -- 456 879");
const { outputFiles } = await build({
  stdin: {
    contents: `import {importStore, MissingCategories} from './worker/catalog';
    export default {async fetch(req) {
      try { return Response.json(await importStore(new URL(req.url).searchParams.get('id'),new Map())); }
      catch(e) { return new Response(e instanceof MissingCategories ? 'category-map.json に分類を追加してください: '+e.names.join('、') : e.message,{status:422}); }
    }}`,
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  format: "esm",
  target: "es2022",
});
const mf = new Miniflare(
  convertV4MiniflareOptions({
    script: outputFiles[0].text,
    modules: true,
    compatibilityDate: "2026-01-01",
  }),
);
try {
  const existing = JSON.parse(await readFile("catalog/stores.json", "utf8"));
  const stores = new Map(existing.map((s) => [s.id, s]));
  for (const id of ids) {
    const response = await mf.dispatchFetch("http://localhost/?id=" + id);
    if (!response.ok) throw new Error(await response.text());
    const store = await response.json();
    stores.set(id, store);
    console.log(store.name, store.items.length + "品");
  }
  // Cabinet Office publishes Japanese holiday dates in a Shift-JIS CSV.
  const holidays = await fetch(
    "https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv",
  );
  if (!holidays.ok) throw new Error("祝日データを更新できません。");
  const firstYear = new Date().getUTCFullYear() - 1;
  const dates = new TextDecoder("shift_jis")
    .decode(await holidays.arrayBuffer())
    .split(/\r?\n/)
    .flatMap((line) => {
      const m = /^(\d{4})\/(\d{1,2})\/(\d{1,2}),/.exec(line);
      return m && Number(m[1]) >= firstYear
        ? [m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0")]
        : [];
    });
  if (!dates.some((day) => Number(day.slice(0, 4)) > firstYear))
    throw new Error("最新の祝日データを確認できません。");
  await writeFile(
    "catalog/holidays.json",
    JSON.stringify([...new Set(dates)].sort(), null, 2) + "\n",
  );
  await writeFile(
    "catalog/stores.json",
    JSON.stringify([...stores.values()], null, 2) + "\n",
  );
} finally {
  await mf.dispose();
}
