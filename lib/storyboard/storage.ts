import type { StudioData } from "./types";

export type StudioStorage = {
  kind: "postgresql";
  mcpRevision: string;
  snapshotRevision: string;
  projectVersions: Record<string, string>;
  assetVersions: Record<string, string>;
  settingsVersion: string | null;
  initialData: StudioData | null;
  baseline: StudioData | null;
  pendingWrite: Promise<void>;
  close: () => void;
};

type StudioApiResponse = {
  ok?: boolean;
  mcpRevision?: string;
  snapshotRevision?: string;
  projectVersions?: Record<string, string>;
  assetVersions?: Record<string, string>;
  settingsVersion?: string | null;
  data?: StudioData | null;
  error?: string;
};

export async function openStorage(): Promise<StudioStorage> {
  const response = await fetch("/api/studio", { cache: "no-store" });
  const payload = (await response.json().catch(() => null)) as StudioApiResponse | null;
  if (!response.ok || !payload?.ok) {
    throw new Error(payload?.error || "Could not connect to PostgreSQL database.");
  }
  return {
    kind: "postgresql",
    mcpRevision: payload.mcpRevision ?? "0",
    snapshotRevision: payload.snapshotRevision ?? "0",
    projectVersions: payload.projectVersions ?? {},
    assetVersions: payload.assetVersions ?? {},
    settingsVersion: payload.settingsVersion ?? null,
    initialData: payload.data ?? null,
    baseline: null,
    pendingWrite: Promise.resolve(),
    close() {},
  };
}

export class WorkspaceConflictError extends Error {}

function changes<T extends { id: string }>(items: T[], before: T[] = [], versions: Record<string, string>) {
  const known = new Map(before.map((item) => [item.id, JSON.stringify(item)]));
  const updates = items.filter((item) => {
    const previous = known.get(item.id);
    known.delete(item.id);
    return previous !== JSON.stringify(item);
  });
  const removed = [...known.keys()];
  const expected = Object.fromEntries([...updates.map((item) => item.id), ...removed].map((id) => [id, versions[id] ?? null]));
  return { updates, removed, expected };
}

function sharedSettings(data: StudioData | null) {
  return data ? {
    models: data.models,
    modelOverrides: data.modelOverrides,
    batchBudgetUsd: data.batchBudgetUsd,
    batchConcurrency: data.batchConcurrency,
    customSkills: data.customSkills ?? [],
    providerAdapters: data.providerAdapters ?? [],
  } : null;
}

export function writeStorage(storage: StudioStorage | null, data: StudioData): Promise<void> {
  if (!storage) return Promise.reject(new Error("PostgreSQL storage is unavailable."));
  storage.pendingWrite = storage.pendingWrite.catch(() => {}).then(async () => {
    const next = structuredClone(data);
    const base = storage.baseline;
    const projects = changes(next.projects, base?.projects, storage.projectVersions);
    const assets = changes(next.assets, base?.assets, storage.assetVersions);
    const settingsChanged = JSON.stringify(sharedSettings(base)) !== JSON.stringify(sharedSettings(next));
    if (!projects.updates.length && !projects.removed.length && !assets.updates.length && !assets.removed.length && !settingsChanged) return;
    const response = await fetch("/api/studio", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Frameby-Mcp-Revision": storage.mcpRevision,
        "X-Frameby-Snapshot-Revision": storage.snapshotRevision,
      },
      body: JSON.stringify({
        ...next, projects: projects.updates, assets: assets.updates,
        patch: {
          projectVersions: projects.expected, assetVersions: assets.expected,
          removedProjects: projects.removed, removedAssets: assets.removed, settingsChanged, settingsVersion: storage.settingsVersion,
        },
      }),
    });
    const payload = (await response.json().catch(() => null)) as StudioApiResponse | null;
    if (response.status === 409) throw new WorkspaceConflictError(payload?.error || "The workspace changed.");
    if (!response.ok || !payload?.ok) throw new Error(payload?.error || "Could not save workspace to PostgreSQL.");
    storage.baseline = next;
    for (const id of projects.removed) delete storage.projectVersions[id];
    for (const id of assets.removed) delete storage.assetVersions[id];
    Object.assign(storage.projectVersions, payload.projectVersions);
    Object.assign(storage.assetVersions, payload.assetVersions);
    if (settingsChanged) storage.settingsVersion = payload.settingsVersion ?? storage.settingsVersion;
    storage.mcpRevision = payload.mcpRevision ?? storage.mcpRevision;
    storage.snapshotRevision = payload.snapshotRevision ?? storage.snapshotRevision;
  });
  return storage.pendingWrite;
}
