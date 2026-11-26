import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { Pool } from "pg";

try {
  loadEnvFile(".env.local");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const standalone = resolve(".next/standalone");
await Promise.all([
  cp("public", resolve(standalone, "public"), { recursive: true }),
  cp(".next/static", resolve(standalone, ".next/static"), { recursive: true }),
]);

const database = new URL(process.env.DATABASE_URL || "postgresql://postgres@127.0.0.1:5432/frameby");
const pool = new Pool({ connectionString: database.href });
const schema = "frameby_e2e_" + randomUUID().replaceAll("-", "");
const media = await mkdtemp(join(tmpdir(), "frameby-e2e-media-"));
try {
  await pool.query("CREATE SCHEMA " + schema);
  const currentOptions = database.searchParams.get("options");
  database.searchParams.set("options", [currentOptions, "-c search_path=" + schema].filter(Boolean).join(" "));
  const server = spawn(process.execPath, [resolve(standalone, "server.js")], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: database.href, FRAMEBY_MEDIA_DIR: media },
  });
  const stop = () => server.kill("SIGTERM");
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  try {
    process.exitCode = await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.once("exit", (code) => resolve(code ?? 0));
    });
  } finally {
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
    await pool.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  }
} finally {
  await pool.end();
  await rm(media, { recursive: true, force: true });
}
