import { projectGroups, timelineForGroup } from "./keyframe-groups";
import { timecode, timedShots } from "./timecode";
import type { StoryNode, StoryProject } from "./types";

const headings = [
  "Shot #", "Group", "Title", "Timecode in", "Timecode out", "Duration (s)", "Camera", "Ratio", "Format",
  "Prompt", "Voiceover", "Linked references", "Approval status", "Reported render cost (USD)",
];

export function buildShotList(project: StoryProject, shotNumber: (shot: StoryNode) => string) {
  const names = new Map(projectGroups(project).map((group) => [group.id, group.name]));
  const nodes = new Map(project.nodes.map((node) => [node.id, node]));
  const references = new Map<string, string[]>();
  for (const edge of project.edges) {
    const source = nodes.get(edge.from);
    if (!source) continue;
    const items = references.get(edge.to) ?? [];
    items.push(source.title + " (" + [edge.role, edge.selectedView].filter(Boolean).join(" · ") + ")");
    references.set(edge.to, items);
  }
  return timedShots(timelineForGroup(project)).map(({ shot, start, end }) => {
    const approval = shot.format === "video" && shot.approvedClip ? "Approved clip"
      : (shot.format === "image" || shot.format === "sketch") && shot.approvedMedia ? "Approved still"
      : shot.media || shot.compositionMedia || shot.blockoutMedia || shot.html ? "Unapproved" : "No output";
    return {
      id: shot.id,
      cells: [
        shotNumber(shot), names.get(shot.groupId ?? "") ?? "Ungrouped", shot.title, timecode(start), timecode(end),
        shot.seconds, shot.camera, shot.ratio, shot.format, shot.prompt, shot.speechText,
        references.get(shot.id)?.join("; ") ?? "", approval,
      ],
    };
  });
}

function csvCell(value: string | number): string {
  // Treat user-authored text beginning with a spreadsheet formula character as literal text.
  const text = typeof value === "string" && (/^[\t\r\n]/.test(value) || /^\s*[=+@\-＝＋＠－]/u.test(value)) ? "'" + value : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}

function markdownCell(value: string | number): string {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/[\\|`*_\[\]~]/g, "\\$&").replace(/\r\n|\r|\n/g, "<br>");
}

export function serializeShotList(
  title: string,
  rows: ReturnType<typeof buildShotList>,
  costs: ReadonlyMap<string, number>,
  format: "csv" | "md",
): string {
  const values = rows.map(({ id, cells }) => {
    const cost = costs.get(id);
    return [...cells, cost === undefined ? "" : Number(cost.toFixed(6))];
  });
  if (format === "csv") {
    return "\uFEFF" + [headings, ...values].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }
  const table = [headings, headings.map(() => "---"), ...values];
  return "# " + markdownCell(title) + " · Shot list\n\n" + table.map((row) => "| " + row.map(markdownCell).join(" | ") + " |").join("\n") + "\n";
}
