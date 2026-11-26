import { projectGroups } from "./keyframe-groups";
import type { RenderRunRecord, StoryProject } from "./types";

export type SpendBucket = {
  id: string;
  label: string;
  runs: number;
  estimatedUsd: number;
  reportedUsd: number;
  approvedUsd: number;
  explorationUsd: number;
};

export type ProjectSpendLedger = {
  totalRuns: number;
  totalEstimatedUsd: number;
  totalReportedUsd: number;
  totalPromptPrepUsd: number;
  approvedSpendUsd: number;
  explorationSpendUsd: number;
  byGroup: SpendBucket[];
  byShot: SpendBucket[];
  byMode: SpendBucket[];
};

function runCost(run: RenderRunRecord): number {
  const confirmed = run.receipt?.confirmed?.totalReportedCostUsd;
  if (typeof confirmed === "number" && Number.isFinite(confirmed)) return confirmed;
  const reported = (run.reportedCostUsd ?? 0) + (run.promptPrepCostUsd ?? 0);
  if (reported > 0) return reported;
  return run.estimatedCostUsd ?? 0;
}

export function buildProjectSpendLedger(project: StoryProject, runs: RenderRunRecord[]): ProjectSpendLedger {
  const nodesById = new Map(project.nodes.map((n) => [n.id, n]));
  const groupsById = new Map(projectGroups(project).map((g) => [g.id, g.name]));

  // Identify approved runs: runs whose output matches a node's approvedMedia/approvedClip or lastRunId on an approved node
  const approvedRunIds = new Set<string>();
  const approvedUrls = new Set<string>();
  for (const node of project.nodes) {
    if (node.approvedMedia) approvedUrls.add(node.approvedMedia);
    if (node.approvedClip) approvedUrls.add(node.approvedClip);
    if ((node.approvedMedia || node.approvedClip) && node.lastRunId) approvedRunIds.add(node.lastRunId);
  }

  const groupMap = new Map<string, SpendBucket>();
  const shotMap = new Map<string, SpendBucket>();
  const modeMap = new Map<string, SpendBucket>();

  const bump = (map: Map<string, SpendBucket>, id: string, label: string, est: number, rep: number, isApproved: boolean) => {
    const bucket = map.get(id) ?? { id, label, runs: 0, estimatedUsd: 0, reportedUsd: 0, approvedUsd: 0, explorationUsd: 0 };
    bucket.runs += 1;
    bucket.estimatedUsd = Number((bucket.estimatedUsd + est).toFixed(6));
    bucket.reportedUsd = Number((bucket.reportedUsd + rep).toFixed(6));
    const effective = rep > 0 ? rep : est;
    if (isApproved) bucket.approvedUsd = Number((bucket.approvedUsd + effective).toFixed(6));
    else bucket.explorationUsd = Number((bucket.explorationUsd + effective).toFixed(6));
    map.set(id, bucket);
  };

  let totalEstimatedUsd = 0;
  let totalReportedUsd = 0;
  let totalPromptPrepUsd = 0;
  let approvedSpendUsd = 0;
  let explorationSpendUsd = 0;

  for (const run of runs) {
    if (run.status === "blocked") continue;
    const est = run.estimatedCostUsd ?? 0;
    const rep = run.receipt?.confirmed?.totalReportedCostUsd ?? ((run.reportedCostUsd ?? 0) + (run.promptPrepCostUsd ?? 0));
    const prep = run.promptPrepCostUsd ?? 0;
    const effective = runCost(run);
    const isApproved =
      approvedRunIds.has(run.id) ||
      Boolean(run.resultMediaUrl && approvedUrls.has(run.resultMediaUrl));

    totalEstimatedUsd += est;
    totalReportedUsd += rep;
    totalPromptPrepUsd += prep;
    if (isApproved) approvedSpendUsd += effective;
    else explorationSpendUsd += effective;

    const node = nodesById.get(run.nodeId) || (run.resultNodeId ? nodesById.get(run.resultNodeId) : undefined);
    const gId = node?.groupId || "__unassigned__";
    const gLabel = node?.groupId ? (groupsById.get(node.groupId) || "Group") : "References / Unassigned";
    bump(groupMap, gId, gLabel, est, rep, isApproved);

    const sId = run.nodeId;
    const sLabel = node?.title || run.plan?.nodeTitle || run.nodeId;
    bump(shotMap, sId, sLabel, est, rep, isApproved);

    bump(modeMap, run.mode, run.mode, est, rep, isApproved);
  }

  return {
    totalRuns: runs.filter((r) => r.status !== "blocked").length,
    totalEstimatedUsd: Number(totalEstimatedUsd.toFixed(6)),
    totalReportedUsd: Number(totalReportedUsd.toFixed(6)),
    totalPromptPrepUsd: Number(totalPromptPrepUsd.toFixed(6)),
    approvedSpendUsd: Number(approvedSpendUsd.toFixed(6)),
    explorationSpendUsd: Number(explorationSpendUsd.toFixed(6)),
    byGroup: [...groupMap.values()].sort((a, b) => (b.reportedUsd || b.estimatedUsd) - (a.reportedUsd || a.estimatedUsd)),
    byShot: [...shotMap.values()].sort((a, b) => (b.reportedUsd || b.estimatedUsd) - (a.reportedUsd || a.estimatedUsd)),
    byMode: [...modeMap.values()].sort((a, b) => (b.reportedUsd || b.estimatedUsd) - (a.reportedUsd || a.estimatedUsd)),
  };
}
