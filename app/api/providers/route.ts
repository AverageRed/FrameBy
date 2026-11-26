import { validMutationOrigin } from "@/lib/api/request";
import { ensureStudioSchema } from "@/lib/db";
import { collectAdapterCatalog, normalizeProviderAdapters } from "@/lib/storyboard/provider-adapters";
import { loadServerCatalog, loadStudioAdapterConfigs, resolveServerOpenRouterKey } from "@/lib/storyboard/render-runner";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const adapters = await loadStudioAdapterConfigs();
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const catalog = await loadServerCatalog(openRouterKey, adapters);
    const extra = collectAdapterCatalog(adapters);
    return Response.json({ ok: true, adapters, catalog, voices: extra.voices }, { headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load provider adapters." },
      { status: 500, headers },
    );
  }
}

export async function PUT(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid provider adapter origin." }, { status: 403, headers });
  }
  try {
    const body = (await request.json().catch(() => null)) as { adapters?: unknown } | null;
    const normalized = normalizeProviderAdapters(body?.adapters);
    const pool = await ensureStudioSchema();
    await pool.query(
      `INSERT INTO studio_settings (id, provider_adapters, updated_at)
       VALUES ('default', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET provider_adapters = EXCLUDED.provider_adapters, updated_at = NOW()`,
      [JSON.stringify(normalized)],
    );
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const catalog = await loadServerCatalog(openRouterKey, normalized);
    return Response.json({ ok: true, adapters: normalized, catalog }, { headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to save provider adapters." },
      { status: 500, headers },
    );
  }
}
