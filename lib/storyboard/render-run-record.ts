import type { RenderMode, RenderPlan, RenderReceipt, RenderRunAttempt, RenderRunRecord, RenderRunStatus, TakeProvenance } from "./types";

export type DbRunRow = {
  id: string;
  idempotency_key: string | null;
  project_id: string;
  node_id: string;
  shot_revision: string;
  mode: RenderMode;
  status: RenderRunStatus;
  provider: string;
  model: string;
  provider_job_id: string | null;
  provider_request_id: string | null;
  plan_json: RenderPlan;
  frozen_manifest_json: Record<string, unknown>;
  request_payload_json: Record<string, unknown>;
  receipt_json: RenderReceipt;
  result_asset_id: string | null;
  result_media_url: string | null;
  result_html: string | null;
  result_node_id: string | null;
  landed_as_candidate: boolean;
  parent_run_id: string | null;
  fork_diff_json: RenderRunRecord["forkDiff"];
  provenance_json: TakeProvenance | null;
  estimated_cost_usd: number | null;
  reported_cost_usd: number | null;
  prompt_prep_cost_usd: number | null;
  error_message: string | null;
  attempts: RenderRunAttempt[];
  created_at: Date | string;
  updated_at: Date | string;
};

export function rowToRun(row: DbRunRow): RenderRunRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    projectId: row.project_id,
    nodeId: row.node_id,
    shotRevision: row.shot_revision,
    mode: row.mode,
    status: row.status,
    provider: row.provider,
    model: row.model,
    providerJobId: row.provider_job_id,
    providerRequestId: row.provider_request_id,
    plan: row.plan_json,
    frozenManifest: row.frozen_manifest_json || {},
    requestPayload: row.request_payload_json || {},
    receipt: row.receipt_json,
    resultAssetId: row.result_asset_id,
    resultMediaUrl: row.result_media_url,
    resultHtml: row.result_html,
    resultNodeId: row.result_node_id,
    landedAsCandidate: Boolean(row.landed_as_candidate),
    parentRunId: row.parent_run_id,
    forkDiff: row.fork_diff_json ?? null,
    provenance: row.provenance_json ?? null,
    estimatedCostUsd: row.estimated_cost_usd,
    reportedCostUsd: row.reported_cost_usd,
    promptPrepCostUsd: row.prompt_prep_cost_usd,
    errorMessage: row.error_message,
    attempts: Array.isArray(row.attempts) ? row.attempts : [],
    createdAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : row.updated_at.toISOString(),
  };
}

