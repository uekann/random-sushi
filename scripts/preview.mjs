import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const test = process.argv.includes("--test");
const state = test
  ? mkdtempSync(join(tmpdir(), "random-sushi-test-"))
  : ".wrangler/state";
const port = test ? "18788" : "8787";
const local = [
  "--local",
  "--config",
  "wrangler.local.jsonc",
  "--persist-to",
  state,
];
function run(bin, args) {
  const result = spawnSync(bin, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!test) run("npm", ["run", "build"]);
run("node_modules/.bin/wrangler", [
  "d1",
  "migrations",
  "apply",
  "DB",
  ...local,
]);
const server = spawn(
  "node_modules/.bin/wrangler",
  [
    "dev",
    ...local,
    "--ip",
    "127.0.0.1",
    "--port",
    port,
    "--inspector-port",
    test ? "19230" : "19229",
    "--show-interactive-dev-session=false",
  ],
  { stdio: "inherit" },
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => server.kill(signal));
server.on("exit", (code) => {
  if (test) rmSync(state, { recursive: true, force: true });
  process.exitCode = code ?? 0;
});
