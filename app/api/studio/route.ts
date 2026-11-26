import { validMutationOrigin } from "@/lib/api/request";
import { readStudio, writeStudio } from "@/lib/api/studio";

export async function GET() {
  return readStudio();
}

export async function PUT(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid studio request origin." }, { status: 403 });
  }
  const revision = request.headers.get("x-frameby-snapshot-revision");
  if (!revision || !/^\d+$/.test(revision)) {
    return Response.json({ ok: false, error: "Reload the workspace to obtain its current revision." }, { status: 428 });
  }
  return writeStudio(request, revision, { browser: true });
}
