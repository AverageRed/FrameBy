import { getPgPool } from "@/lib/db";

export async function GET(request: Request) {
  // Keep readiness checks at request time.
  void request.url;
  const headers = { "Cache-Control": "no-store" };
  try {
    await getPgPool().query("SELECT 1");
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
