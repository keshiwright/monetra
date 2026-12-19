// psql inside the local Supabase database container. It cannot reach a hosted project.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const config = readFileSync(new URL("../../supabase/config.jsonc", import.meta.url), "utf8");
const projectId = /^\s*"project_id"\s*:\s*"([^"]+)"/m.exec(config)?.[1];
assert.ok(projectId, "project_id missing from supabase/config.jsonc");
const container = process.env.SUPABASE_DB_CONTAINER ?? `supabase_db_${projectId}`;

// onNotice receives stderr as it arrives, which is where psql's \warn writes.
export function psql(sql, onNotice) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", [
      "exec", "-i", container,
      "psql", "-U", "postgres", "-d", "postgres", "-qtA", "-v", "ON_ERROR_STOP=1",
    ]);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => {
      err += chunk;
      onNotice?.(err);
    });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve(out.trim()) : reject(new Error(err)));
    child.stdin.end(sql);
  });
}
