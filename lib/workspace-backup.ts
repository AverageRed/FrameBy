export const workspaceLimit = 32 * 1024 * 1024;

export type WorkspaceSnapshot = {
  projects: unknown[];
  assets: unknown[];
  active: string;
  folders?: { id: string; name: string; parentId: string | null; emoji: string | null }[];
  mediaAssets?: { id: string; sha256: string; mimeType: string; byteSize: number; dataUrl: string }[];
  batchBudgetUsd?: number | null;
  batchConcurrency?: number;
  models?: Record<string, string>;
  modelOverrides?: Record<string, boolean>;
  timelineCollapsed?: boolean;
};

export type Backup = {
  revision: number;
  savedAt: string | null;
  snapshot?: WorkspaceSnapshot;
  mcpRevision?: string;
  snapshotRevision?: string;
};

export function isWorkspaceSnapshot(value: unknown): value is WorkspaceSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<WorkspaceSnapshot>;
  return Array.isArray(snapshot.projects)
    && snapshot.projects.every((value) => {
      if (!value || typeof value !== "object") return false;
      const project = value as Record<string, unknown>;
      return typeof project.name === "string" && Array.isArray(project.nodes)
        && Array.isArray(project.sequence) && Array.isArray(project.edges) && project.nodes.length <= 1000;
    })
    && Array.isArray(snapshot.assets) && typeof snapshot.active === "string";
}
