import { getAuthDatabase } from "@/lib/auth";
import { isWorkspaceSnapshot, workspaceLimit } from "@/lib/workspace-backup";


type BackupRow = { revision: number; saved_at: string; snapshot: string };

function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

async function authorize(request: Request) {
  const configured = await getAuthDatabase();
  if (!configured) return reply({ message: "Accounts are unavailable on this server." }, 503);

  const session = await configured.auth.api.getSession({ headers: request.headers });
  if (!session) return reply({ message: "Sign in to access your workspace backup." }, 401);

  return { database: configured.database, userId: session.user.id };
}

export async function GET(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;

  const includeSnapshot = new URL(request.url).searchParams.get("restore") === "1";
  const row = access.database.prepare(includeSnapshot
    ? "SELECT revision, saved_at, snapshot FROM workspace_backup WHERE user_id = ?"
    : "SELECT revision, saved_at FROM workspace_backup WHERE user_id = ?"
  ).get(access.userId) as BackupRow | undefined;
  if (!row) return reply({ revision: 0, savedAt: null });

  return reply({
    revision: row.revision,
    savedAt: row.saved_at,
    ...(includeSnapshot ? { snapshot: JSON.parse(row.snapshot) } : {}),
  });
}

export async function PUT(request: Request) {
  const origin = request.headers.get("origin");
  if (!process.env.BETTER_AUTH_URL || origin !== new URL(process.env.BETTER_AUTH_URL).origin) {
    return reply({ message: "Invalid workspace request origin." }, 403);
  }
  const access = await authorize(request);
  if (access instanceof Response) return access;

  const reader = request.body?.getReader();
  if (!reader) return reply({ message: "Missing workspace backup." }, 400);
  const decoder = new TextDecoder();
  let length = 0;
  let payload = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > workspaceLimit) {
      await reader.cancel();
      return reply({ message: "Workspace exceeds the 32 MB account backup limit." }, 413);
    }
    payload += decoder.decode(value, { stream: true });
  }

  let input;
  try {
    input = JSON.parse(payload + decoder.decode());
  } catch {
    return reply({ message: "Invalid workspace backup." }, 400);
  }
  if (!Number.isSafeInteger(input?.revision) || input.revision < 0 || !isWorkspaceSnapshot(input.snapshot)) {
    return reply({ message: "Invalid workspace backup." }, 400);
  }

  const { revision, snapshot } = input;
  const savedAt = new Date().toISOString();
  const serialized = JSON.stringify(snapshot);
  const result = revision === 0
    ? access.database.prepare("INSERT OR IGNORE INTO workspace_backup VALUES (?, 1, ?, ?)").run(access.userId, savedAt, serialized)
    : access.database.prepare(
      "UPDATE workspace_backup SET revision = revision + 1, saved_at = ?, snapshot = ? WHERE user_id = ? AND revision = ?",
    ).run(savedAt, serialized, access.userId, revision);

  if (!result.changes) return reply({ message: "The account backup changed. Review the latest backup before saving again." }, 409);
  return reply({ revision: revision + 1, savedAt });
}
