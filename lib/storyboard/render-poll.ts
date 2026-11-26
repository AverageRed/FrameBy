import { ensureStudioSchema } from "@/lib/db";
import { persistMediaAsset } from "./media-store";
import { landRenderOutputSafely, type LandedPatch } from "./render-landing";
import { pollProviderJob } from "./render-job-status";
import { rowToRun, type DbRunRow } from "./render-run-record";
import { loadStudioAdapterConfigs } from "./render-planning";
import { resolveAdapterForModel } from "./provider-adapters";
import type { RenderReceipt, RenderRunRecord, RenderRunStatus, StoryNode } from "./types";

/**
 * Resumes/polls an in-flight provider video job strictly by saved provider_job_id (never resubmits!).
 */
const activePolls = new Map<string, ReturnType<typeof pollRenderRunOnce>>();

export function pollRenderRun(runId: string, openRouterKey?: string) {
  const latest = activePolls.get(runId);
  if (latest) return latest;
  const pending = pollRenderRunOnce(runId, openRouterKey).finally(() => activePolls.delete(runId));
  activePolls.set(runId, pending);
  return pending;
}

async function pollRenderRunOnce(runId: string, openRouterKey?: string): Promise<{
  run: RenderRunRecord;
  projectRevision?: string;
  mcpRevision?: string;
  landedNode?: StoryNode;
  landedPatch?: LandedPatch;
}> {
  const pool = await ensureStudioSchema();
  const { rows } = await pool.query<DbRunRow>("SELECT * FROM studio_render_runs WHERE id = $1", [runId]);
  if (!rows[0]) throw new Error("Render run not found.");
  const run = rowToRun(rows[0]);

  if (run.status !== "running" && run.status !== "cancel_requested") {
    return { run };
  }
  if (!run.providerJobId) {
    throw new Error("Run has no saved provider job ID to poll.");
  }

  const attempts = [...run.attempts];
  const jobId = run.providerJobId;
  const result = await pollProviderJob(run, jobId, openRouterKey, adapterForRun);

  if (result.status === "running") {
    const now = new Date().toISOString();
    attempts.push({ attempt: attempts.length + 1, startedAt: now, finishedAt: now, status: "processing", providerJobId: jobId });
    const updated = await pool.query<DbRunRow>(
      "UPDATE studio_render_runs SET attempts = $2::jsonb, updated_at = NOW() WHERE id = $1 RETURNING *",
      [runId, JSON.stringify(attempts)],
    );
    return { run: rowToRun(updated.rows[0]) };
  }

  if (result.status === "succeeded" && result.mediaUrl) {
    const stored = await persistMediaAsset(result.mediaUrl, { allowSvg: run.provider === "mock" });
    const mime = stored.mimeType;
    const landed = await landRenderOutputSafely({
      projectId: run.projectId,
      nodeId: run.nodeId,
      runId: run.id,
      mode: run.mode,
      submittedShotRevision: String(run.frozenManifest?.contentRevision || run.shotRevision),
      models: run.plan.models,
      assetVersions: run.plan.assetVersions || {},
      mediaUrl: stored.url,
      effectiveSeconds: run.plan.output.effectiveSeconds,
      provenance: run.provenance,
      forceCandidate: run.frozenManifest.forceCandidate === true,
    });

    const completedAt = new Date().toISOString();
    const reportedCostUsd = result.reportedCostUsd ?? null;
    attempts.push({
      attempt: attempts.length + 1,
      startedAt: completedAt,
      finishedAt: completedAt,
      status: "completed",
      providerJobId: run.providerJobId,
    });

    const updatedReceipt: RenderReceipt = {
      ...run.receipt,
      status: "succeeded",
      updatedAt: completedAt,
      completedAt,
      confirmed: {
        ...run.receipt.confirmed,
        reportedCostUsd,
        totalReportedCostUsd:
          reportedCostUsd !== null || run.promptPrepCostUsd !== null
            ? Number(((reportedCostUsd ?? 0) + (run.promptPrepCostUsd ?? 0)).toFixed(6))
            : null,
        mediaType: mime,
        rawStatus: "completed",
        providerCharged: reportedCostUsd !== 0 || (run.promptPrepCostUsd ?? 0) > 0,
      },
    };

    const updated = await pool.query<DbRunRow>(
      `UPDATE studio_render_runs
       SET status = 'succeeded', receipt_json = $2::jsonb,
           result_asset_id = $3, result_media_url = $4,
           result_node_id = $5, landed_as_candidate = $6,
           reported_cost_usd = $7, attempts = $8::jsonb, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [
        runId,
        JSON.stringify(updatedReceipt),
        stored.assetId,
        stored.url,
        landed.targetNodeId,
        landed.landedAsCandidate,
        reportedCostUsd,
        JSON.stringify(attempts),
      ],
    );
    return {
      run: rowToRun(updated.rows[0]),
      projectRevision: landed.projectRevision,
      mcpRevision: landed.mcpRevision,
      landedPatch: landed.landedPatch,
      landedNode: landed.landedNode,
    };
  }

  const completedAt = new Date().toISOString();
  const status = result.status === "cancelled" ? "cancelled" : "failed";
  const errMsg = result.error ?? (status === "failed" ? "The provider completed without returning media." : null);
  attempts.push({
    attempt: attempts.length + 1, startedAt: completedAt, finishedAt: completedAt,
    status, providerJobId: jobId, error: errMsg,
  });
  const receipt: RenderReceipt = {
    ...run.receipt, status, updatedAt: completedAt, completedAt,
    confirmed: { ...run.receipt.confirmed, error: errMsg, rawStatus: status },
  };
  const updated = await pool.query<DbRunRow>(
    `UPDATE studio_render_runs
     SET status = $5, receipt_json = $2::jsonb, error_message = $3, attempts = $4::jsonb, updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [runId, JSON.stringify(receipt), errMsg, JSON.stringify(attempts), status],
  );
  return { run: rowToRun(updated.rows[0]) };
}

async function adapterForRun(run: RenderRunRecord) {
  const config = (await loadStudioAdapterConfigs()).find((item) => item.id === run.provider);
  const match = config && resolveAdapterForModel(run.model, run.mode, [config], run.provider, true);
  if (!match) throw new Error("Restore the provider adapter used to submit this job.");
  const original = run.frozenManifest.adapter as { kind?: string; baseUrl?: string | null } | undefined;
  if (original && (original.kind !== config.kind || original.baseUrl !== (config.baseUrl ?? null))) {
    throw new Error("Restore the original adapter endpoint before resuming this job.");
  }
  return match;
}


export async function cancelRenderRun(runId: string): Promise<RenderRunRecord> {
  const pool = await ensureStudioSchema();
  const { rows } = await pool.query<DbRunRow>("SELECT * FROM studio_render_runs WHERE id = $1", [runId]);
  if (!rows[0]) throw new Error("Render run not found.");
  const run = rowToRun(rows[0]);

  if (["succeeded", "failed", "blocked", "cancelled"].includes(run.status)) {
    return run;
  }

  // Distinguish queued/local cancellation (no provider job ID yet) vs requesting cancellation on an already-submitted provider job
  const hasRemoteJob = Boolean(run.providerJobId);
  if (run.status === "submitting" || run.status === "preparing_prompt" || run.status === "submission_status_unknown") {
    throw new Error("Wait for provider submission to be confirmed before cancelling.");
  }
  let confirmedCancelled = !hasRemoteJob;
  if (run.providerJobId && run.provider !== "openrouter" && run.provider !== "mock") {
    const { adapter, config } = await adapterForRun(run);
    if (!adapter.cancel) throw new Error("This provider adapter does not support cancellation.");
    confirmedCancelled = (await adapter.cancel(run.providerJobId, config, run.model)).cancelled;
  }
  const nextStatus: RenderRunStatus = confirmedCancelled ? "cancelled" : "cancel_requested";
  const now = new Date().toISOString();
  const updatedReceipt: RenderReceipt = {
    ...run.receipt,
    status: nextStatus,
    updatedAt: now,
    completedAt: confirmedCancelled ? now : run.receipt.completedAt,
    confirmed: {
      ...run.receipt.confirmed,
      rawStatus: hasRemoteJob ? (confirmedCancelled ? "provider_cancelled" : "provider_cancellation_requested") : "cancelled_before_submission",
    },
  };
  const updated = await pool.query<DbRunRow>(
    `UPDATE studio_render_runs SET status = $2, receipt_json = $3::jsonb, updated_at = NOW()
     WHERE id = $1 AND status = $4 RETURNING *`,
    [runId, nextStatus, JSON.stringify(updatedReceipt), run.status],
  );
  if (updated.rows[0]) return rowToRun(updated.rows[0]);
  const latest = await pool.query<DbRunRow>("SELECT * FROM studio_render_runs WHERE id = $1", [runId]);
  if (!latest.rows[0]) throw new Error("Render run not found.");
  return rowToRun(latest.rows[0]);
}

