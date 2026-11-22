import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";

function configureAuth(database: DatabaseSync, baseURL: string, secret: string) {
  return betterAuth({
    database,
    baseURL,
    secret,
    emailAndPassword: { enabled: true },
    appName: "Frameby",
  });
}

type AuthDatabase = {
  auth: ReturnType<typeof configureAuth>;
  database: DatabaseSync;
};

let initialization: Promise<AuthDatabase> | undefined;

export function getAuthDatabase() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!secret || secret.length < 32 || !baseURL) return undefined;

  initialization ??= (async () => {
    const path = resolve(/* turbopackIgnore: true */ process.env.FRAMEBY_DB_PATH ?? ".frameby/frameby.sqlite");
    mkdirSync(dirname(path), { recursive: true });
    const database = new DatabaseSync(path);
    try {
      database.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
      const auth = configureAuth(database, baseURL, secret);
      await (await auth.$context).runMigrations();
      database.exec(`
        CREATE TABLE IF NOT EXISTS workspace_backup (
          user_id TEXT PRIMARY KEY,
          revision INTEGER NOT NULL,
          saved_at TEXT NOT NULL,
          snapshot TEXT NOT NULL
        )
      `);
      return { auth, database };
    } catch (error) {
      database.close();
      throw error;
    }
  })().catch((error) => {
    initialization = undefined;
    throw error;
  });

  return initialization;
}
