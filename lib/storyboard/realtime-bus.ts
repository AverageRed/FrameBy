import { EventEmitter } from "node:events";
import type { CollabPresence } from "./types";

export type ProjectSyncEvent = {
  type: "project_updated" | "presence" | "lock" | "review_comment" | "agent_take";
  projectId: string;
  source?: "browser" | "mcp" | "render" | "review";
  revision?: string;
  mcpRevision?: string;
  nodeIds?: string[];
  newTakes?: number;
  actor?: string;
  presence?: CollabPresence[];
  locks?: Record<string, { clientId: string; name: string; color: string; updatedAt: number }>;
  timestamp: string;
};

type CollabState = {
  emitter: EventEmitter;
  presenceByProject: Map<string, Map<string, CollabPresence>>;
  locksByProject: Map<string, Map<string, { clientId: string; name: string; color: string; updatedAt: number }>>;
};

const globalBus = globalThis as typeof globalThis & { __framebyCollabState?: CollabState };

function state(): CollabState {
  if (!globalBus.__framebyCollabState) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(200);
    globalBus.__framebyCollabState = {
      emitter,
      presenceByProject: new Map(),
      locksByProject: new Map(),
    };
  }
  return globalBus.__framebyCollabState;
}

const PRESENCE_TTL_MS = 25_000;
const LOCK_TTL_MS = 20_000;

function pruneProject(projectId: string): {
  presence: CollabPresence[];
  locks: Record<string, { clientId: string; name: string; color: string; updatedAt: number }>;
} {
  const now = Date.now();
  const s = state();
  const pMap = s.presenceByProject.get(projectId) ?? new Map<string, CollabPresence>();
  for (const [id, entry] of pMap) {
    if (now - entry.updatedAt > PRESENCE_TTL_MS) pMap.delete(id);
  }
  const lMap = s.locksByProject.get(projectId) ?? new Map<string, { clientId: string; name: string; color: string; updatedAt: number }>();
  for (const [nodeId, entry] of lMap) {
    if (now - entry.updatedAt > LOCK_TTL_MS) lMap.delete(nodeId);
  }
  return {
    presence: [...pMap.values()],
    locks: Object.fromEntries(lMap.entries()),
  };
}

export function publishProjectEvent(event: Omit<ProjectSyncEvent, "timestamp">): void {
  const payload: ProjectSyncEvent = { ...event, timestamp: new Date().toISOString() };
  state().emitter.emit(`project:${event.projectId}`, payload);
  state().emitter.emit("project:*", payload);
}

export function subscribeProjectEvents(projectId: string, listener: (event: ProjectSyncEvent) => void): () => void {
  const channel = `project:${projectId}`;
  state().emitter.on(channel, listener);
  return () => {
    state().emitter.off(channel, listener);
  };
}

export function updatePresence(projectId: string, entry: Omit<CollabPresence, "updatedAt">): {
  presence: CollabPresence[];
  locks: Record<string, { clientId: string; name: string; color: string; updatedAt: number }>;
} {
  const s = state();
  let pMap = s.presenceByProject.get(projectId);
  if (!pMap) {
    pMap = new Map();
    s.presenceByProject.set(projectId, pMap);
  }
  pMap.set(entry.clientId, { ...entry, updatedAt: Date.now() });

  let lMap = s.locksByProject.get(projectId);
  if (!lMap) {
    lMap = new Map();
    s.locksByProject.set(projectId, lMap);
  }
  for (const [nodeId, lock] of lMap) {
    if (lock.clientId === entry.clientId && nodeId !== entry.editingNodeId) {
      lMap.delete(nodeId);
    }
  }
  if (entry.editingNodeId) {
    const existing = lMap.get(entry.editingNodeId);
    if (!existing || existing.clientId === entry.clientId || Date.now() - existing.updatedAt > LOCK_TTL_MS) {
      lMap.set(entry.editingNodeId, {
        clientId: entry.clientId,
        name: entry.name,
        color: entry.color,
        updatedAt: Date.now(),
      });
    }
  }

  const snapshot = pruneProject(projectId);
  publishProjectEvent({
    type: "presence",
    projectId,
    presence: snapshot.presence,
    locks: snapshot.locks,
  });
  return snapshot;
}

export function removePresence(projectId: string, clientId: string): void {
  const s = state();
  s.presenceByProject.get(projectId)?.delete(clientId);
  const lMap = s.locksByProject.get(projectId);
  if (lMap) {
    for (const [nodeId, lock] of lMap) {
      if (lock.clientId === clientId) lMap.delete(nodeId);
    }
  }
  const snapshot = pruneProject(projectId);
  publishProjectEvent({
    type: "presence",
    projectId,
    presence: snapshot.presence,
    locks: snapshot.locks,
  });
}

export function getPresenceSnapshot(projectId: string) {
  return pruneProject(projectId);
}
