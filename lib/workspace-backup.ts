export const workspaceLimit = 32 * 1024 * 1024;

export type WorkspaceSnapshot = {
  projects: unknown[];
  assets: unknown[];
  active: string;
  models?: Record<string, string>;
  modelOverrides?: Record<string, boolean>;
  timelineCollapsed?: boolean;
};

export type Backup = {
  revision: number;
  savedAt: string | null;
  snapshot?: WorkspaceSnapshot;
};

export function isWorkspaceSnapshot(value: unknown): value is WorkspaceSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<WorkspaceSnapshot>;
  return Array.isArray(snapshot.projects) && snapshot.projects.length > 0
    && snapshot.projects.every((value) => {
      if (!value || typeof value !== "object") return false;
      const project = value as Record<string, unknown>;
      return typeof project.name === "string" && Array.isArray(project.nodes)
        && Array.isArray(project.sequence) && Array.isArray(project.edges) && project.nodes.length <= 1000;
    })
    && Array.isArray(snapshot.assets) && typeof snapshot.active === "string";
}
