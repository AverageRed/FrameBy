import { Pool } from "pg";

const globalForPg = globalThis as typeof globalThis & {
  __framebyPool?: Pool;
  __framebySchemaReadyV8?: Promise<void>;
};

export function getDatabaseUrl() {
  return process.env.DATABASE_URL || "postgresql://frameby:frameby@127.0.0.1:5433/frameby";
}

export function getPgPool(): Pool {
  if (!globalForPg.__framebyPool) {
    globalForPg.__framebyPool = new Pool({
      connectionString: getDatabaseUrl(),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 30_000,
    });
  }
  return globalForPg.__framebyPool;
}

export async function ensureStudioSchema(): Promise<Pool> {
  const pool = getPgPool();
  globalForPg.__framebySchemaReadyV8 ??= (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS studio_mcp_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        revision BIGINT NOT NULL DEFAULT 0
      );
      ALTER TABLE studio_mcp_state ADD COLUMN IF NOT EXISTS snapshot_revision BIGINT NOT NULL DEFAULT 0;
      INSERT INTO studio_mcp_state (id) VALUES (1) ON CONFLICT DO NOTHING;
      CREATE TABLE IF NOT EXISTS studio_settings (
        id TEXT PRIMARY KEY,
        models JSONB NOT NULL DEFAULT '{}'::jsonb,
        model_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
        active_project_id TEXT NOT NULL DEFAULT '',
        timeline_collapsed BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE studio_settings ADD COLUMN IF NOT EXISTS batch_budget_usd DOUBLE PRECISION;
      ALTER TABLE studio_settings ADD COLUMN IF NOT EXISTS batch_concurrency INTEGER NOT NULL DEFAULT 2;
      ALTER TABLE studio_settings ADD COLUMN IF NOT EXISTS custom_skills JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE studio_settings ADD COLUMN IF NOT EXISTS provider_adapters JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE studio_settings ADD COLUMN IF NOT EXISTS ai_base_url TEXT;
      CREATE TABLE IF NOT EXISTS studio_projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        plot JSONB NOT NULL DEFAULT '{}'::jsonb,
        nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
        sequence JSONB NOT NULL DEFAULT '[]'::jsonb,
        edges JSONB NOT NULL DEFAULT '[]'::jsonb,
        sort_order INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS studio_folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT REFERENCES studio_folders(id)
      );
      ALTER TABLE studio_folders ADD COLUMN IF NOT EXISTS emoji TEXT;
      ALTER TABLE studio_projects ADD COLUMN IF NOT EXISTS folder_id TEXT REFERENCES studio_folders(id);
      ALTER TABLE studio_projects ADD COLUMN IF NOT EXISTS groups JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE studio_projects ADD COLUMN IF NOT EXISTS timeline_group_id TEXT NOT NULL DEFAULT '';
      ALTER TABLE studio_projects ADD COLUMN IF NOT EXISTS music_track JSONB;
      ALTER TABLE studio_projects ADD COLUMN IF NOT EXISTS beat_markers JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE studio_projects ADD COLUMN IF NOT EXISTS custom_skills JSONB NOT NULL DEFAULT '[]'::jsonb;
      CREATE TABLE IF NOT EXISTS studio_assets (
        id TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS studio_custom_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Custom',
        cover TEXT,
        project_json JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS studio_review_shares (
        token TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        group_id TEXT,
        label TEXT NOT NULL DEFAULT 'Client review',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_studio_review_shares_project ON studio_review_shares (project_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS studio_review_comments (
        id TEXT PRIMARY KEY,
        share_token TEXT NOT NULL REFERENCES studio_review_shares(token) ON DELETE CASCADE,
        project_id TEXT NOT NULL,
        node_id TEXT NOT NULL,
        author_name TEXT NOT NULL DEFAULT 'Reviewer',
        body TEXT NOT NULL,
        pin_x DOUBLE PRECISION,
        pin_y DOUBLE PRECISION,
        status TEXT NOT NULL DEFAULT 'comment',
        resolved BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_studio_review_comments_share ON studio_review_comments (share_token, created_at);
      CREATE INDEX IF NOT EXISTS idx_studio_review_comments_project ON studio_review_comments (project_id, node_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS workspace_backup (
        user_id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL,
        saved_at TEXT NOT NULL,
        snapshot TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS studio_media_assets (
        id TEXT PRIMARY KEY,
        sha256 TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        data_url TEXT,
        last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE studio_media_assets ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      ALTER TABLE studio_media_assets ALTER COLUMN data_url DROP NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_studio_media_assets_sha256 ON studio_media_assets (sha256);
      CREATE TABLE IF NOT EXISTS studio_prepared_prompts (
        cache_key TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        node_id TEXT NOT NULL,
        shot_revision TEXT NOT NULL,
        mode TEXT NOT NULL,
        text_model TEXT NOT NULL,
        prompt TEXT NOT NULL,
        reported_cost_usd DOUBLE PRECISION,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_studio_prepared_prompts_lookup
        ON studio_prepared_prompts (project_id, node_id, mode, created_at DESC);
      CREATE TABLE IF NOT EXISTS studio_render_runs (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT UNIQUE,
        project_id TEXT NOT NULL,
        node_id TEXT NOT NULL,
        shot_revision TEXT NOT NULL,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'openrouter',
        model TEXT NOT NULL DEFAULT '',
        provider_job_id TEXT,
        provider_request_id TEXT,
        plan_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        frozen_manifest_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        request_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        receipt_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        result_asset_id TEXT,
        result_media_url TEXT,
        result_html TEXT,
        result_node_id TEXT,
        landed_as_candidate BOOLEAN NOT NULL DEFAULT FALSE,
        parent_run_id TEXT,
        fork_diff_json JSONB,
        provenance_json JSONB,
        estimated_cost_usd DOUBLE PRECISION,
        reported_cost_usd DOUBLE PRECISION,
        prompt_prep_cost_usd DOUBLE PRECISION,
        error_message TEXT,
        attempts JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_studio_render_runs_project_node
        ON studio_render_runs (project_id, node_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_studio_render_runs_status
        ON studio_render_runs (status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_studio_render_runs_provider_job
        ON studio_render_runs (provider_job_id) WHERE provider_job_id IS NOT NULL;
    `);
  })().catch((error) => {
    globalForPg.__framebySchemaReadyV8 = undefined;
    throw error;
  });

  await globalForPg.__framebySchemaReadyV8;
  return pool;
}
