import { betterAuth } from "better-auth";
import { username } from "better-auth/plugins/username";
import { signupDisabled } from "./workspace-lock";
import type { Pool } from "pg";
import { ensureStudioSchema } from "./db";

function configureAuth(pool: Pool, baseURL: string, secret: string) {
  return betterAuth({
    database: pool,
    baseURL,
    secret,
    emailAndPassword: { enabled: true, disableSignUp: signupDisabled() },
    rateLimit: { enabled: !/^(1|true)$/i.test(process.env.FRAMEBY_DISABLE_AUTH_RATE_LIMIT ?? "") },
    plugins: [username()],
    appName: "Frameby",
  });
}

type AuthDatabase = {
  auth: ReturnType<typeof configureAuth>;
  pool: Pool;
};

let initialization: Promise<AuthDatabase> | undefined;

export function getAuthDatabase() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!secret || secret.length < 32 || !baseURL) return undefined;

  initialization ??= (async () => {
    const pool = await ensureStudioSchema();
    const auth = configureAuth(pool, baseURL, secret);
    await (await auth.$context).runMigrations();
    return { auth, pool };
  })().catch((error) => {
    initialization = undefined;
    throw error;
  });

  return initialization;
}
