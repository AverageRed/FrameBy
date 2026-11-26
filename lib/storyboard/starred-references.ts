import { referenceRoles } from "./guidance";
import { isValidEdgePolicy } from "./render-planner";
import type { EdgePolicy, StoryEdge, StoryNode, StoryProject } from "./types";

export function isShotNode(node: StoryNode): boolean {
  return !node.removed && (node.kind === "keyframe" || node.kind === "variant");
}

export function starReferenceRole(node: StoryNode): string {
  if (node.starRole && referenceRoles.includes(node.starRole)) return node.starRole;
  return node.referenceRole && referenceRoles.includes(node.referenceRole) ? node.referenceRole : "Reference";
}

export function starReferencePolicy(node: StoryNode): EdgePolicy {
  return isValidEdgePolicy(node.starPolicy) ? node.starPolicy : "required";
}

/**
 * Adds the missing edge from every starred reference to the supplied shots.
 * Existing links are never changed, and references are never linked to each other.
 */
export function linkStarredReferences(project: StoryProject, shotIds: Iterable<string>, referenceId?: string): StoryEdge[] {
  const targets = new Set(shotIds);
  if (!targets.size) return [];
  const starred = project.nodes.filter((node) => !node.removed && node.kind === "reference" && node.starred === true && (!referenceId || node.id === referenceId));
  if (!starred.length) return [];
  const linked = new Set(project.edges.map((edge) => edge.from + "\u0000" + edge.to));
  const added: StoryEdge[] = [];
  for (const shot of project.nodes) {
    if (!targets.has(shot.id) || !isShotNode(shot)) continue;
    for (const reference of starred) {
      if (reference.id === shot.id) continue;
      const key = reference.id + "\u0000" + shot.id;
      if (linked.has(key)) continue;
      linked.add(key);
      const edge: StoryEdge = {
        from: reference.id,
        to: shot.id,
        role: starReferenceRole(reference),
        policy: starReferencePolicy(reference),
      };
      project.edges.push(edge);
      added.push(edge);
    }
  }
  return added;
}
