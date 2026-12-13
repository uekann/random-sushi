import { readFile, readdir } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { unstable_getMiniflareWorkerOptions } from "wrangler";
import { officialMenu } from "./menu-fixture.mjs";

const { main, workerOptions } = unstable_getMiniflareWorkerOptions(
  "wrangler.local.jsonc",
);
const { outputFiles } = await build({
  entryPoints: [main],
  bundle: true,
  write: false,
  format: "esm",
  target: "es2022",
});
const mf = new Miniflare(
  convertV4MiniflareOptions({
    compatibilityDate: workerOptions.compatibilityDate,
    assets: workerOptions.assets,
    d1Databases: workerOptions.d1Databases,
    modules: true,
    script: outputFiles[0].text,
    host: "127.0.0.1",
    port: 18788,
    outboundService: officialMenu,
  }),
);
const db = await mf.getD1Database("DB");
for (const file of (await readdir("migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort())
  await db.prepare(await readFile("migrations/" + file, "utf8")).run();
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => mf.dispose());
