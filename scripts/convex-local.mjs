#!/usr/bin/env node
// Runs a Convex CLI command against the local dev backend (.convex/local), talking to it
// directly instead of going through Convex's cloud API, e.g.:
//   node scripts/convex-local.mjs run admin:wipeGameData
//   node scripts/convex-local.mjs env set ALLOW_DEV_TOOLS true
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const config = JSON.parse(
  readFileSync(new URL("../.convex/local/default/config.json", import.meta.url), "utf8"),
);
const env = {
  ...process.env,
  CONVEX_DEPLOYMENT: "",
  CONVEX_SELF_HOSTED_URL: `http://127.0.0.1:${config.ports.cloud}`,
  CONVEX_SELF_HOSTED_ADMIN_KEY: config.adminKey,
};
execFileSync("npx", ["convex", ...process.argv.slice(2)], { env, stdio: "inherit" });
