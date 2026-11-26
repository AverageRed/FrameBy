import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { ensureProjectGroups, groupBounds, layoutVariantTrees } from "../../lib/storyboard/keyframe-groups";
import { normalizeProject } from "../../lib/storyboard/project-normalization";
import type { StoryProject } from "../../lib/storyboard/types";
import { makeNode } from "../../lib/storyboard/sample";
import { newProject } from "../../lib/storyboard/templates";

function voiceFixture() {
  const rate = 8_000;
  const frames = rate / 2;
  const wav = Buffer.alloc(44 + frames * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) wav.writeInt16LE(Math.round(Math.sin(i / 5) * (i < frames / 2 ? 3500 : 22_000)), 44 + i * 2);
  return "data:audio/wav;base64," + wav.toString("base64");
}

test("migrates legacy shots, seeds continuity links, and respects a disconnect", () => {
  const project = newProject("Legacy storyboard");
  const opening = project.nodes[0];
  opening.groupId = "second";
  project.groups = [
    { id: "first", name: "First row", accent: "#667788", x: 0, y: -300 },
    { id: "second", name: "Second row", accent: "#667788", x: 0, y: 0 },
  ];
  const inserted = { ...makeNode({ kind: "keyframe", title: "Bridge", x: 300 }), kind: "inbetween" };
  const closing = makeNode({ kind: "keyframe", groupId: "second", x: 600 });
  const legacy = {
    ...project,
    nodes: [...project.nodes, inserted, closing],
    sequence: [opening.id, inserted.id, closing.id],
    edges: [
      { from: opening.id, to: inserted.id, role: "Previous shot" },
      { from: closing.id, to: inserted.id, role: "Next shot" },
    ],
  };

  const loaded = structuredClone(legacy) as StoryProject;
  ensureProjectGroups(loaded, { preserveLayout: true });
  const imported = normalizeProject(legacy, { preserveIds: true });
  for (const upgraded of [loaded, imported]) {
    expect(upgraded.nodes[1]).toMatchObject({ kind: "keyframe", title: "Bridge", groupId: "second" });
    expect(upgraded.sequence).toEqual(legacy.sequence);
    expect(upgraded.edges.filter((edge) => !edge.autoKeyframe)).toEqual(legacy.edges);
    expect(upgraded.edges).toHaveLength(6);
    expect(upgraded.edges.filter((edge) => edge.autoKeyframe)).toEqual(expect.arrayContaining([
      { from: inserted.id, to: opening.id, role: "Continuity", policy: "context", autoKeyframe: true },
      { from: opening.id, to: closing.id, role: "Continuity", policy: "context", autoKeyframe: true },
    ]));
    upgraded.edges = upgraded.edges.filter((edge) => edge.from !== inserted.id || edge.to !== opening.id);
    ensureProjectGroups(upgraded, { preserveLayout: true });
    expect(upgraded.edges).toHaveLength(5);
  }
});

test("keeps stacked keyframe groups clear of growing variant branches", () => {
  const project = newProject("Stacked groups");
  const [top] = project.nodes;
  const first = { id: "top", name: "First row", accent: "#667788", x: 0, y: 0 };
  const second = { id: "bottom", name: "Second row", accent: "#667788", x: 0, y: 340 };
  top.groupId = first.id;
  const below = makeNode({ kind: "keyframe", groupId: second.id, x: top.x, y: top.y + 340 });
  const variant = makeNode({ kind: "variant", parent: top.id, groupId: first.id });
  project.groups = [first, second];
  project.sequence = [top.id, below.id];
  project.nodes.push(below, variant);

  layoutVariantTrees(project);

  const upperBounds = groupBounds(project, first);
  const lowerBounds = groupBounds(project, second);
  expect(lowerBounds.y).toBeGreaterThan(upperBounds.y + upperBounds.h);
  expect(below.x).toBe(top.x);
  layoutVariantTrees(project);
  expect(groupBounds(project, second)).toEqual(lowerBounds);
});

test.describe("local production workspace", () => {
  let projectId: string | undefined;

  const username = "director_" + randomUUID().slice(0, 8);
  const password = "fixture-password-1234";
  test.beforeAll(async ({ request, baseURL }) => {
    const signup = await request.post("/api/auth/sign-up/email", {
      headers: { Origin: baseURL! },
      data: { username, email: username + "@example.test", password, name: "E2E Director" },
    });
    expect(signup.ok(), await signup.text()).toBe(true);
  });

  test.beforeEach(async ({ context, page }, testInfo) => {
    await page.goto("/projects");
    await expect(page).toHaveURL(/\/login/);
    await page.getByLabel("Username or email").fill(/script|caret|universal/.test(testInfo.title) ? username : username + "@example.test");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL((url) => url.pathname === "/projects");
    expect((await context.request.get("/api/studio")).status()).toBe(200);
    expect((await (await context.request.get("/api/auth/config")).json()).workspaceLocked).toBe(true);
  });

  test.afterEach(async ({ context }) => {
    if (projectId) {
      await context.request.patch("/api/projects", { data: { id: projectId, action: "delete" } });
      projectId = undefined;
    }
  });

  test("creates a board from a script and edits a shot through the command palette", async ({ page }) => {
    const name = "Script E2E " + randomUUID().slice(0, 8);
    await page.goto("/projects");
    await page.getByRole("button", { name: "Import script", exact: true }).click();
    const importer = page.getByRole("dialog");
    await importer.locator("textarea").fill("1. Sunrise\nVO: A new day.\n2. City lights");
    await importer.getByRole("button", { name: "Preview shots" }).click();
    await expect(importer.locator(".script-preview-list li")).toHaveCount(2);
    await importer.getByLabel("Project name").fill(name);
    await importer.getByRole("button", { name: "Create storyboard" }).click();
    await page.waitForURL("**/projects/*");
    projectId = new URL(page.url()).pathname.split("/").at(-1);
    const clips = page.locator("#timeline .clip");
    await expect(clips).toHaveCount(2);
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Command palette" });
    await dialog.getByRole("searchbox").fill("add keyframe");
    await dialog.getByRole("searchbox").press("Enter");
    await page.getByRole("dialog", { name: "New keyframe" }).getByRole("button", { name: /^Image/ }).click();
    await expect(clips).toHaveCount(3);
    await page.keyboard.press("Control+z");
    await expect(clips).toHaveCount(2);

    const positionWarnings: string[] = [];
    page.on("console", (event) => {
      if (event.type() === "error" && event.text().includes("invalid value for the")) positionWarnings.push(event.text());
    });
    const opening = await clips.first().getAttribute("data-id");
    const closing = await clips.last().getAttribute("data-id");
    await expect(page.locator("#nodes .graph-next-key")).toHaveCount(1);
    await expect(page.locator("#nodes .graph-insert-key")).toHaveCount(1);
    await expect(page.locator("#nodes .graph-next-wire .wire-line")).toHaveCount(1);
    const heights = await page.locator("#nodes .node.keyframe, #nodes .graph-next-key").evaluateAll((cards) =>
      cards.map((card) => card.getBoundingClientRect().height));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
    await page.getByRole("button", { name: "Fit all nodes" }).click();
    const firstCard = page.locator(`#nodes .node[data-node="${opening}"]`);
    const firstPosition = await firstCard.getAttribute("style");
    await page.locator(`#nodes [data-action="add-next-key"][data-id="${opening}"]`).click();
    await expect(firstCard).toHaveAttribute("style", firstPosition!);
    expect(positionWarnings).toEqual([]);
    await expect(clips).toHaveCount(3);
    await expect(clips.last()).toHaveAttribute("data-id", closing!);
    const middle = await clips.nth(1).getAttribute("data-id");

    await page.getByRole("button", { name: "Fit all nodes" }).click();
    await page.locator(`#nodes [data-action="insert-key"][data-id="${opening}"]`).click();
    const insert = page.getByRole("dialog", { name: "Insert keyframe" });
    const saved = page.waitForResponse((res) => res.url().endsWith("/api/studio") && res.request().method() === "PUT");
    await insert.getByRole("button", { name: /^Image/ }).click();
    await expect(clips).toHaveCount(4);
    await expect(clips.nth(2)).toHaveAttribute("data-id", middle!);
    const inserted = await clips.nth(1).getAttribute("data-id");
    await expect(page.locator(`#nodes .node.keyframe[data-node="${inserted}"]`)).toHaveCount(1);
    expect((await saved).ok()).toBe(true);
    await expect.poll(async () => {
      const { data } = await (await page.request.get("/api/studio")).json();
      const project = data.projects.find((item: { id: string }) => item.id === projectId);
      return project.edges.filter((edge: { to: string; from: string }) => edge.to === inserted || edge.from === inserted);
    }).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: opening, to: inserted, role: "Previous shot" }),
      expect.objectContaining({ from: middle, to: inserted, role: "Next shot" }),
      expect.objectContaining({ from: closing, to: inserted, role: "Continuity", policy: "context" }),
      expect.objectContaining({ from: inserted, to: closing, role: "Continuity", policy: "context" }),
    ]));
    await clips.nth(2).click();
    for (const [from, to, color] of [
      [inserted, closing, "rgb(197, 166, 255)"],
      [opening, inserted, "rgb(132, 197, 234)"],
    ]) {
      const line = page.locator(`#wires [data-edge="${from}:${to}"] .wire-line`);
      await expect(line).toHaveAttribute("d", /^M.+/);
      await expect(line).toHaveCSS("stroke-opacity", "1");
      await expect(line).toHaveCSS("stroke-width", "3.25px");
      await expect(line).toHaveCSS("stroke", color!);
      await expect(line).toHaveCSS("stroke-dasharray", "none");
      await expect(line).toHaveAttribute("marker-start", "url(#wire-socket-start)");
      await expect(line).toHaveAttribute("marker-end", "url(#wire-socket-end)");
    }
    // Neighbouring keyframes get one straight cable instead of a curved detour.
    const adjacentPath = await page.locator(`#wires [data-edge="${opening}:${inserted}"] .wire-line`).getAttribute("d");
    expect(adjacentPath).toMatch(/^M[-\d. ]+ L[-\d. ]+$/);

    const wire = (from: string, to: string) => page.locator(`#wires [data-edge="${from}:${to}"]`);
    const node = (id: string) => page.locator(`#nodes .node[data-node="${id}"]`);
    // Reciprocals stay in the saved link list but share one visible cable.
    await expect(wire(closing!, inserted!)).toHaveCount(0);
    const visible = wire(inserted!, closing!).locator(".wire-line");
    const headerBottom = await page.locator("#nodes .group-head").first().evaluate((header) => {
      const group = header.closest<HTMLElement>(".group-box")!;
      return group.offsetTop + group.clientTop + (header as HTMLElement).offsetHeight;
    });
    expect(await visible.evaluate((line) => (line as SVGPathElement).getBBox().y)).toBeGreaterThan(headerBottom);
    await page.getByRole("button", { name: "Fit all nodes" }).click();
    await node(opening!).locator(".node-visual").hover();
    await expect(node(opening!)).toHaveAttribute("data-wire-node", "anchor");
    await expect(node(inserted!)).toHaveAttribute("data-wire-node", "neighbor");
    await expect(wire(opening!, inserted!)).toHaveAttribute("data-wire-highlight", "");
    await expect(wire(inserted!, closing!)).not.toHaveAttribute("data-wire-highlight", "");
    await expect(wire(inserted!, closing!)).toHaveCSS("opacity", "0.2");
    await expect(wire(opening!, inserted!)).toHaveCSS("opacity", "1");

    await wire(inserted!, closing!).locator(".wire-hit").dispatchEvent("pointerover", { pointerType: "mouse" });
    await expect(node(closing!)).toHaveAttribute("data-wire-node", "anchor");
    await expect(node(inserted!)).toHaveAttribute("data-wire-node", "anchor");
    await expect(wire(inserted!, closing!)).toHaveAttribute("data-wire-highlight", "");
    await expect(page.locator("#wires [data-wire-highlight]")).toHaveCount(1);
    await expect(node(opening!)).toHaveCSS("opacity", "0.35");
    await expect(node(inserted!)).toHaveCSS("opacity", "1");
    await page.locator("#viewport").dispatchEvent("pointerleave");
    await expect(page.locator("[data-connection-hover], [data-wire-highlight], [data-wire-node]")).toHaveCount(0);
    await expect(node(opening!)).toHaveCSS("opacity", "1");
    await expect(wire(opening!, inserted!)).toHaveCSS("opacity", "1");
    await wire(opening!, inserted!).locator(".wire-hit").dispatchEvent("click");
    const linkEditor = page.getByRole("dialog", { name: "Reference link" });
    await expect(linkEditor.getByLabel("Reference role")).toHaveValue("Previous shot");
    await linkEditor.getByRole("button", { name: "Done" }).click();

    const addVariant = async () => {
      const variants = page.locator("#nodes .node.variant");
      const count = await variants.count();
      await page.locator('#inspector [data-action="variant"]').click();
      await page.getByRole("dialog", { name: "New variant" }).getByRole("button", { name: /^Image/ }).click();
      await expect(variants).toHaveCount(count + 1);
      const variant = page.locator("#nodes .node.variant.selected");
      await expect(variant).toHaveCount(1);
      return (await variant.getAttribute("data-node"))!;
    };
    const card = (id: string) => page.locator(`#nodes .node[data-node="${id}"]`);
    const position = (id: string) => card(id).evaluate((node) => ({
      x: (node as HTMLElement).offsetLeft,
      y: (node as HTMLElement).offsetTop,
      width: (node as HTMLElement).offsetWidth,
    }));
    await clips.first().click();
    const openingPosition = await position(opening!);
    const beforeBranch = await position(inserted!);
    const parent = await addVariant();
    const child = await addVariant();
    const rootPos = await position(parent);
    const childPos = await position(child);
    expect(await position(opening!)).toEqual(openingPosition);
    expect(rootPos.x).toBe(openingPosition.x);
    expect(rootPos.y).toBeGreaterThan(openingPosition.y);
    expect(childPos.x).toBeGreaterThan(rootPos.x);
    expect(childPos.y).toBeGreaterThan(rootPos.y);
    const nextPos = await position(inserted!);
    expect(nextPos.y).toBe(openingPosition.y);
    expect(nextPos.x).toBeGreaterThan(beforeBranch.x);
    expect(nextPos.x).toBeGreaterThan(childPos.x + childPos.width);

    await page.getByRole("button", { name: "Fit all nodes" }).click();
    await card(parent).locator(".node-head").click();
    await page.keyboard.press("Backspace");
    await expect(card(parent)).toHaveCount(0);
    await expect(card(child)).toBeVisible();
    await expect(page.locator(`#wires [data-edge="${parent}:${child}"]`)).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(card(parent)).toBeVisible();
    await expect(card(child)).toBeVisible();
    await card(parent).click({ button: "right" });
    await page.getByRole("dialog").getByRole("button", { name: /Delete branch/ }).click();
    await expect(card(parent)).toHaveCount(0);
    await expect(card(child)).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(card(parent)).toBeVisible();
    await expect(card(child)).toBeVisible();
  });

  test("links universal references and deletes a mixed modifier selection in one undo", async ({ page }) => {
    const seed = newProject("Universal references " + randomUUID().slice(0, 8));
    const opening = seed.nodes[0];
    const reference = makeNode({ kind: "reference", title: "Hero reference", referenceRole: "Identity", y: -290 });
    seed.nodes.push(reference);
    seed.edges.push({ from: reference.id, to: opening.id, role: "Style", policy: "preferred" });
    const created = await page.request.post("/api/projects", { data: { name: seed.name, imported: seed } });
    expect(created.status()).toBe(201);
    projectId = (await created.json()).id;
    await page.goto("/projects/" + projectId);
    const clips = page.locator("#timeline .clip");
    await expect(clips).toHaveCount(1);
    const firstId = (await clips.first().getAttribute("data-id"))!;
    const outlineRef = page.locator("#outline .outline-row").filter({ hasText: "Hero reference" });
    await outlineRef.click();
    const refId = (await outlineRef.getAttribute("data-id"))!;
    await page.locator("#inspector [data-action=toggle-star]").click();
    const star = page.getByRole("dialog", { name: "Universal reference" });
    await expect(star.locator('input[name="existing"]')).not.toBeChecked();
    await star.getByRole("button", { name: "Turn on universal reference" }).click();
    await expect(outlineRef.getByLabel("Universal reference", { exact: true })).toBeVisible();

    for (let count = 1; count <= 3; count++) {
      await page.locator("#timeline .time-next-key").last().click();
      await expect(clips).toHaveCount(count + 1);
    }
    await expect(page.locator("#timeline .time-next-key")).toHaveCount(1);
    const shotIds = await clips.evaluateAll((elements) => elements.map((element) => element.getAttribute("data-id")!));
    const readProject = async () => {
      const { data } = await (await page.request.get("/api/studio")).json();
      return data.projects.find((project: typeof seed) => project.id === projectId) as typeof seed;
    };
    const expectedLinks = [
      { from: refId, to: firstId, role: "Style", policy: "preferred" },
      ...shotIds.slice(1).map((to) => ({ from: refId, to, role: "Identity", policy: "required" })),
    ];
    await expect.poll(async () => (await readProject()).edges.filter((edge) => edge.from === refId)).toEqual(expectedLinks);

    await clips.nth(3).click();
    const otherWire = page.locator(`#wires g[data-edge="${refId}:${firstId}"] .wire-line`);
    await expect(otherWire).toHaveAttribute("d", /^M.+/);
    await expect(otherWire).toHaveCSS("stroke-opacity", "1");
    const focusedWire = page.locator(`#wires g[data-edge="${refId}:${shotIds[3]}"]`);
    await expect(focusedWire).toHaveClass(/incident/);
    const departure = (line: Element) => (line as SVGPathElement).getPointAtLength(0).x;
    expect(await otherWire.evaluate(departure)).not.toBe(await focusedWire.locator(".wire-line").evaluate(departure));
    const lens = page.getByRole("button", { name: "Reference Impact Lens", exact: true });
    await lens.click();
    await expect(lens).toHaveAttribute("aria-pressed", "true");
    await lens.click();
    await expect(lens).toHaveAttribute("aria-pressed", "false");

    // Progressive-disclosure Inspector tabs keep Shot calm while exposing Links and Details on demand
    await page.locator("#inspector").getByRole("tab", { name: /^Links/ }).click();
    await expect(page.locator("#inspector")).toContainText("Hero reference");
    await page.locator("#inspector").getByRole("tab", { name: /^Details/ }).click();
    await expect(page.locator("#inspector [data-render-plan=true]")).toBeVisible();
    await page.locator("#inspector").getByRole("tab", { name: "Shot", exact: true }).click();
    await expect(page.locator("#inspector #prompt")).toBeVisible();
    const templateSource = await readProject();
    templateSource.edges = templateSource.edges.filter((edge) => edge.from !== refId || edge.to === firstId);
    const templateResponse = await page.request.post("/api/templates", { data: { project: templateSource } });
    expect(templateResponse.status()).toBe(201);
    const { template } = await templateResponse.json();
    const forkResponse = await page.request.post("/api/projects", { data: { name: "Universal template copy", customTemplateId: template.id } });
    expect(forkResponse.status()).toBe(201);
    const { id: copyId } = await forkResponse.json();
    try {
      const { data } = await (await page.request.get("/api/studio")).json();
      const copy = data.projects.find((project: typeof seed) => project.id === copyId) as typeof seed;
      const copyRef = copy.nodes.find((node) => node.starred)!;
      expect(copy.edges.filter((edge) => edge.from === copyRef.id)).toEqual([
        { from: copyRef.id, to: copy.sequence[0], role: "Style", policy: "preferred" },
        ...copy.sequence.slice(1).map((to) => ({ from: copyRef.id, to, role: "Identity", policy: "required" })),
      ]);
    } finally {
      await page.request.patch("/api/projects", { data: { id: copyId, action: "delete" } });
      await page.request.delete("/api/templates", { data: { id: template.id } });
    }
    await outlineRef.click();
    await page.locator("#inspector [data-action=toggle-star]").click();
    await page.locator("#timeline .time-next-key").last().click();
    await expect(clips).toHaveCount(5);
    await expect.poll(async () => {
      const project = await readProject();
      return [project.sequence.length, project.edges.filter((edge) => edge.from === refId)];
    }).toEqual([5, expectedLinks]);

    await clips.nth(1).click();
    await clips.nth(2).click({ modifiers: ["Control"] });
    await page.locator(`#outline .outline-row[data-id="${shotIds[3]}"]`).click({ modifiers: ["Meta"] });
    const bulk = page.getByRole("group", { name: "Bulk selection actions" });
    await expect(bulk).toContainText("3 selected");
    await page.keyboard.press("Backspace");
    await expect(clips).toHaveCount(2);
    for (const id of [shotIds[1], shotIds[2], shotIds[3]]) {
      await expect(page.locator(`#nodes [data-node="${id}"]`)).toHaveCount(0);
    }
    await expect.poll(async () => (await readProject()).edges.some((edge) => shotIds.slice(1).includes(edge.from) || shotIds.slice(1).includes(edge.to))).toBe(false);
    await page.keyboard.press("Control+z");
    await expect(clips).toHaveCount(5);
    await expect.poll(async () => (await readProject()).edges.filter((edge) => edge.from === refId)).toEqual(expectedLinks);
    await clips.nth(1).click();
    await clips.nth(2).click({ modifiers: ["Shift"] });
    await clips.nth(3).click({ modifiers: ["Control"] });
    await bulk.getByRole("button", { name: "Delete selected nodes" }).click({ modifiers: ["Control"] });
    await expect(clips).toHaveCount(2);
    for (const id of [shotIds[1], shotIds[2], shotIds[3]]) {
      await expect(page.locator(`#nodes [data-node="${id}"]`)).toHaveCount(0);
    }
    await page.keyboard.press("Control+z");
    await expect(clips).toHaveCount(5);

    await clips.nth(0).click();
    await clips.nth(1).click({ modifiers: ["Control"] });
    await expect(page.locator("#nodes [data-multi-selected=true]")).toHaveCount(2);
    await expect(page.locator("#nodes [data-multi-selected=true]").first()).toHaveCSS("outline-width", "3px");
    await expect(bulk.getByRole("button")).toHaveCount(2);
    await bulk.getByRole("button", { name: "Duplicate into a group" }).click();
    const duplicate = page.getByRole("dialog", { name: "Duplicate into a group" });
    await duplicate.getByRole("button", { name: "Duplicate 2 nodes" }).click();
    await expect(clips).toHaveCount(7);
    await expect.poll(async () => {
      const project = await readProject();
      const [firstCopy, secondCopy] = project.sequence.slice(5);
      const firstGroup = project.nodes.find((node) => node.id === firstCopy)?.groupId;
      const secondGroup = project.nodes.find((node) => node.id === secondCopy)?.groupId;
      return {
        originals: project.sequence.slice(0, 5),
        shareNewGroup: Boolean(firstGroup && firstGroup === secondGroup && !seed.groups?.some((group) => group.id === firstGroup)),
        copiedWires: [
          project.edges.some((edge) => edge.from === refId && edge.to === firstCopy && edge.role === "Style"),
          project.edges.some((edge) => edge.from === refId && edge.to === secondCopy && edge.role === "Identity"),
          project.edges.some((edge) => edge.from === firstCopy && edge.to === secondCopy && edge.role === "Continuity"),
        ],
      };
    }).toEqual({ originals: [...shotIds, expect.any(String)], shareNewGroup: true, copiedWires: [true, true, true] });
    await page.keyboard.press("Control+z");
    await expect(clips).toHaveCount(5);

    await outlineRef.click();
    await page.locator("#inspector [data-action=toggle-star]").click();
    await star.getByRole("button", { name: "Turn on universal reference" }).click();
    await clips.last().click();
    await page.locator('#inspector [data-action="variant"]').click();
    await page.getByRole("dialog", { name: "New variant" }).getByRole("button", { name: /^Image/ }).click();
    await expect(page.locator("#nodes .node.variant")).toHaveCount(1);
    await page.keyboard.press("Control+d");
    await expect(page.locator("#nodes .node.variant")).toHaveCount(2);
    // Obedient variant tree with a collapsible branch toggle (no numbered junctions)
    const branchToggle = page.locator("#nodes .node-branch-toggle").first();
    await expect(branchToggle).toContainText("2 variants");
    await branchToggle.click();
    await expect(page.locator("#nodes .node.variant")).toHaveCount(0);
    await branchToggle.click();
    await expect(page.locator("#nodes .node.variant")).toHaveCount(2);
    await expect.poll(async () => {
      const project = await readProject();
      return project.nodes.filter((node) => node.kind === "variant").map((node) =>
        project.edges.filter((edge) => edge.from === refId && edge.to === node.id).map((edge) => edge.policy));
    }).toEqual([["required"], ["required"]]);
    await clips.first().click({ modifiers: ["Alt"] });
    await expect(page.getByRole("button", { name: "Close quick preview" })).toBeVisible();
  });

  test("keeps inspector focus and caret across autosaves", async ({ page }) => {
    const created = await page.request.post("/api/projects", { data: { name: "Typing fixture " + randomUUID().slice(0, 8) } });
    expect(created.status()).toBe(201);
    projectId = (await created.json()).id;
    await page.goto("/projects/" + projectId);
    const title = page.getByLabel("Frame name", { exact: true });
    const saved = page.waitForResponse((res) => res.url().endsWith("/api/studio") && res.request().method() === "PUT");
    await title.fill("Opening shot test");
    await title.press("Home");
    await title.press("ArrowRight");
    expect((await saved).ok()).toBe(true);
    await expect(title).toBeFocused();
    await page.keyboard.type("!");
    await expect(title).toHaveValue("O!pening shot test");
  });

  test("keeps menus reachable and keyboard navigable on a narrow viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 680 });
    await page.getByRole("button", { name: "Filter projects" }).click();
    const filter = page.getByRole("dialog", { name: "Filter projects" });
    await page.keyboard.press("End");
    await expect(filter.getByRole("button", { name: "With shots" })).toBeFocused();
    await page.keyboard.press("Home");
    await expect(filter.getByRole("button", { name: "All projects" })).toBeFocused();
    await page.keyboard.press("Escape");

    const created = await page.request.post("/api/projects", { data: { name: "Menu fixture " + randomUUID().slice(0, 8) } });
    expect(created.status()).toBe(201);
    projectId = (await created.json()).id;

    let release!: () => void;
    const deferred = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/api/studio", async (route) => {
      await deferred;
      await route.continue();
    }, { times: 1 });
    await page.goto("/projects/" + projectId);
    try {
      await expect(page.locator("#toolbar")).toHaveAttribute("inert", "");
      await expect(page.locator("#timeline")).toHaveAttribute("inert", "");
    } finally {
      release();
    }
    await expect(page.locator("#toolbar")).not.toHaveAttribute("inert", "");
    await page.getByRole("button", { name: "Add node", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Add node" }).getByRole("button", { name: /Reference library/ })).toBeVisible();
    await page.keyboard.press("Escape");

    const batch = page.getByRole("button", { name: "Batch render queue" });
    await expect(batch).toBeInViewport({ ratio: 1 });
    await batch.click();
    await page.keyboard.press("End");
    await expect(page.getByRole("menuitem", { name: /Rerender stale shots/ })).toBeFocused();
    await page.keyboard.press("Escape");
    await page.locator("#project-label").click();
    await page.keyboard.press("End");
    await expect(page.getByRole("menuitem", { name: "Import project" })).toBeFocused();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Inspector", exact: true }).click();
    const ratio = page.locator("select[data-field=ratio]");
    await ratio.selectOption("9:16");
    await expect(ratio).toHaveValue("9:16");
  });

  test("sends saved sketch and linked still as provider-ready images", async ({ page }) => {
    const project = newProject("Sketch fixture");
    const shot = project.nodes[0];
    const sketch = "/api/media/asset_abc123";
    const reference = makeNode({ kind: "reference", title: "Linked still", media: "/storyboard/shot-1.webp" });
    Object.assign(shot, { format: "sketch", prompt: "Pink cat", media: sketch, inputMedia: sketch });
    project.nodes.push(reference);
    project.edges.push({ from: reference.id, to: shot.id, role: "Reference" });
    const created = await page.request.post("/api/projects", { data: { name: project.name, imported: project } });
    expect(created.status()).toBe(201);
    projectId = (await created.json()).id;

    await page.route("**" + sketch, (route) => route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="250"><path d="M20 20 L100 120" stroke="black"/></svg>',
    }));
    await page.route("**/api/openrouter", (route) => route.fulfill({
      json: { available: true, compatible: true, mockAvailable: false, baseUrl: "http://127.0.0.1:11434/v1" },
    }));
    await page.route("**/api/openrouter?*", async (route) => {
      if (route.request().method() !== "POST") return route.fulfill({ json: { data: [] } });
      const { messages } = route.request().postDataJSON();
      const images = messages[1].content.filter((part: { type: string }) => part.type === "image_url");
      if (images.length !== 2 || images.some((part: { image_url: { url: string } }) => !part.image_url.url.startsWith("data:image/jpeg;base64,"))) {
        return route.fulfill({ status: 422, json: { error: { message: "Provider returned error" } } });
      }
      return route.fulfill({ json: { choices: [{ message: { content: '{"strokes":[{"kind":"line","points":[[0.1,0.1],[0.8,0.8]]}]}' } }] } });
    });
    const config = page.waitForResponse((response) => response.url().endsWith("/api/openrouter"));
    await page.goto("/projects/" + projectId);
    await config;
    await page.getByRole("button", { name: "Generate sketch", exact: true }).click();
    await expect(page.getByText("Generation complete.", { exact: true })).toBeVisible();
    await expect(page.locator("#nodes .node.keyframe img")).toHaveAttribute("src", /^data:image\/png;base64,/);
  });

  test("saves non-destructive node image edits and passes them to the render plan", async ({ page }) => {
    const request = page.request;
    const project = newProject("Image Studio " + randomUUID().slice(0, 8));
    const created = await request.post("/api/projects", { data: { name: project.name, imported: project } });
    expect(created.status()).toBe(201);
    projectId = (await created.json()).id;
    await page.goto("/projects/" + projectId);
    await expect(page.locator("#timeline .clip")).toHaveCount(1);
    await page.getByRole("button", { name: "Image Studio", exact: true }).click();
    const editor = page.getByRole("dialog", { name: /Image Studio/ });
    await expect(editor.getByText("Import an image to start editing.")).toBeVisible();
    const chooser = page.waitForEvent("filechooser");
    await editor.getByRole("button", { name: "Import image" }).click();
    await (await chooser).setFiles({
      name: "color-chart.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><path fill="#d86032" d="M0 0h120v160H0z"/><path fill="#4779b2" d="M120 0h120v160H120z"/></svg>'),
    });
    const presets = editor.getByRole("combobox", { name: "Filter preset" });
    await expect(presets.locator("option:not([disabled])")).toHaveCount(21);
    await presets.selectOption("Noir");
    await editor.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(presets).toHaveValue("Original");
    await editor.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(presets).toHaveValue("Noir");
    await editor.getByRole("button", { name: "Reset adjustments" }).click();
    await expect(presets).toHaveValue("Original");
    await editor.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(presets).toHaveValue("Noir");
    await editor.getByRole("button", { name: "Crop", exact: true }).click();
    const canvas = editor.locator(".studio-stage canvas");
    await expect(canvas).toBeVisible();
    const stage = await canvas.boundingBox();
    expect(stage).not.toBeNull();
    const { x, y, width, height } = stage!;
    await page.mouse.move(x + width * 0.1, y + height * 0.1);
    await page.mouse.down();
    await page.mouse.move(x + width * 0.65, y + height * 0.7, { steps: 5 });
    await page.mouse.up();
    await editor.getByRole("button", { name: "Preview crop" }).click();
    await editor.getByRole("button", { name: "Rotate right 90 degrees" }).click();
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => [Math.round(el.width / 10), Math.round(el.height / 10)])).toEqual([10, 13]);
    const editedPixel = await canvas.evaluate((el: HTMLCanvasElement) => Array.from(el.getContext("2d")!.getImageData(48, 52, 1, 1).data));
    expect(editedPixel.slice(0, 3)).toEqual([editedPixel[0], editedPixel[0], editedPixel[0]]);
    const saving = page.waitForResponse((res) => res.url().endsWith("/api/studio") && res.request().method() === "PUT");
    await editor.getByRole("button", { name: "Save image edits" }).click();
    expect((await saving).ok()).toBe(true);
    const { data } = await (await request.get("/api/studio")).json();
    const frame = data.projects.find((item: { id: string }) => item.id === projectId).nodes[0];
    expect(frame.media).toMatch(/^data:image\/svg\+xml;/);
    expect(frame.compositionMedia).toMatch(/^data:image\/png;/);
    await page.reload();
    await page.getByRole("button", { name: "Image Studio", exact: true }).click();
    await expect(presets).toHaveValue("Noir");
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => [Math.round(el.width / 10), Math.round(el.height / 10)])).toEqual([10, 13]);

    const input = { projectId, nodeId: frame.id, mode: "image", models: { image: "mock/image-ref", text: "mock/text" }, mockMode: true };
    const planResponse = await request.post("/api/renders/plan", { data: input });
    expect(planResponse.ok(), await planResponse.text()).toBe(true);
    const { plan } = await planResponse.json();
    expect(plan.textModelInputs.promptPreview).toContain("Noir preset");
    expect(plan.textModelInputs.promptPreview).toContain("90° rotation");
    expect(plan.rendererInputs.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: "Edited still", disposition: "attached" }),
    ]));
    await editor.getByRole("button", { name: "Close", exact: true }).click();
    let release!: () => void;
    const deferred = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/api/renders", async (route) => {
      await deferred;
      await route.continue({ postData: JSON.stringify({ ...route.request().postDataJSON(), models: input.models, mockMode: true }) });
    }, { times: 1 });
    const finished = page.waitForResponse((res) => res.url().endsWith("/api/renders") && res.request().method() === "POST");
    await page.locator('#inspector [data-action="generate"]').click();
    const source = page.locator(`#nodes [data-node="${frame.id}"]`);
    try {
      await expect(source).toHaveAttribute("data-render-state", "generating");
      await expect(source).toHaveCSS("animation-name", "node-generating");
    } finally {
      release();
    }
    const rendered = await finished;
    expect(rendered.ok(), await rendered.text()).toBe(true);
    const { run } = await rendered.json();
    expect(run.status).toBe("succeeded");
    expect(run.landedAsCandidate).toBe(true);
    const candidate = page.locator(`#nodes [data-node="${run.resultNodeId}"]`);
    await expect(candidate).toHaveAttribute("data-render-state", "complete");
    await expect(candidate).toHaveCSS("border-top-color", "rgb(117, 212, 165)");
    await page.getByRole("button", { name: "Fit all nodes" }).click();
    await candidate.locator(".node-head").click();
    await expect(candidate).not.toHaveAttribute("data-render-state", "complete");
    await page.reload();
    await page.getByRole("button", { name: "Image Studio", exact: true }).click();
    await expect(presets).toHaveValue("Noir");
  });

  test("compares cuts and takes, exports media, and shares a revocable review", async ({ page, browser, baseURL }) => {
    const request = page.request;
    const project = newProject("Review E2E " + randomUUID().slice(0, 8));
    const previous = project.nodes[0];
    const shot = makeNode({ title: "A street at sunrise", prompt: "Overhead establishing shot", media: "/storyboard/shot-1.webp",
      speechText: "A new day.", audioMedia: voiceFixture(), audioDuration: 0.5, seconds: 0.5, groupId: previous.groupId });
    const next = makeNode({ title: "City lights", prompt: "Tilt up to the city", media: "/storyboard/shot-2.webp", seconds: 0.5,
      transition: { kind: "crossfade", duration: 0.25 }, groupId: previous.groupId });
    project.musicTrack = { title: "Fixture music", media: voiceFixture(), volume: 0.4, duckVolume: 0.08 };
    const alternate = makeNode({ title: "Sunrise alternate", kind: "variant", parent: shot.id,
      media: "/storyboard/shot-3.webp", groupId: previous.groupId });
    project.nodes = [shot, next, alternate];
    project.sequence = [shot.id, next.id];
    const created = await request.post("/api/projects", { data: { name: project.name, imported: project } });
    expect(created.status()).toBe(201);
    projectId = (await created.json()).id;
    await page.goto("/projects/" + projectId);
    await expect(page.locator("#timeline .clip")).toHaveCount(2);
    await expect(page.locator("#timeline .clip").first().locator(".clip-waveform i")).toHaveCount(24);
    const waveform = await page.locator("#timeline .clip").first().locator(".clip-waveform i").evaluateAll((bars) =>
      bars.map((bar) => Number.parseFloat((bar as HTMLElement).style.height)));
    expect(waveform.at(-1)!).toBeGreaterThan(waveform[0]);
    await page.getByRole("button", { name: "3D stage", exact: true }).click();
    const stage = page.getByRole("dialog", { name: /3D Pre-Vis Stage/ });
    await stage.getByRole("button", { name: "Add object", exact: true }).click();
    await expect(stage.getByRole("combobox", { name: "Scene object" }).locator("option")).toHaveCount(4);
    await stage.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(stage.getByRole("combobox", { name: "Scene object" }).locator("option")).toHaveCount(3);
    await stage.getByRole("combobox", { name: "Pre-vis render pass" }).selectOption("normal");
    const normalDownload = page.waitForEvent("download");
    await stage.getByRole("button", { name: "Download view" }).click();
    expect((await normalDownload).suggestedFilename()).toMatch(/-normal\.png$/);
    await stage.getByRole("button", { name: "Close", exact: true }).click();
    await page.route("**/api/openrouter?*", async (route) => {
      const request = route.request();
      if (new URL(request.url()).searchParams.get("path") !== "/api/v1/chat/completions") return route.continue();
      const payload = request.postDataJSON();
      expect(payload.model).toBe("fixture-vision");
      expect(payload.response_format).toEqual({ type: "json_object" });
      expect(payload.messages[1].content.filter((part: { type: string }) => part.type === "image_url")).toHaveLength(2);
      await route.fulfill({ json: { choices: [{ message: { content: '{"answers":{"face":{"score":4},"outfit":{"score":4},"hand":{"score":4},"pose":{"score":4}}}' } }] } });
    });
    await page.getByRole("button", { name: "Compare cut", exact: true }).click();
    const comparison = page.getByRole("dialog", { name: "Compare cut" });
    await comparison.getByRole("button", { name: "Check this cut" }).click();
    await expect(comparison.getByText("Likely match", { exact: false })).toHaveCount(3);
    await comparison.getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("button", { name: "Compare takes", exact: true }).click();
    const takes = page.getByRole("dialog", { name: /Compare takes/ });
    await takes.getByRole("button", { name: "Score selected takes" }).click();
    await expect(takes.getByText("Ranked takes")).toBeVisible();
    await expect(takes.getByRole("button", { name: "Approve take" })).toBeVisible();
    await takes.getByRole("button", { name: "Close", exact: true }).click();

    await page.getByRole("button", { name: "Play storyboard" }).click();
    await page.getByRole("button", { name: "Fullscreen theater mode" }).click();
    await expect(page.getByRole("heading", { name: "Director presentation" })).toBeVisible();
    await page.getByRole("button", { name: "Toggle safe-zone guides" }).click();
    await expect(page.locator(".safe-zone-overlay")).toBeVisible();
    await page.getByRole("button", { name: "Close playback" }).click();

    async function downloadOption(name: string) {
      await page.getByRole("button", { name: "Export slideshow, GIF, or folder", exact: true }).click();
      const download = page.waitForEvent("download");
      await page.getByRole("dialog", { name: "Export & deliver" }).getByRole("button", { name: new RegExp("^" + name) }).click();
      const file = await download;
      const path = (await file.path())!;
      return { name: file.suggestedFilename(), bytes: await readFile(path), path };
    }
    const mp4 = await downloadOption("Animatic video");
    expect(mp4.name).toMatch(/\.mp4$/);
    expect(mp4.bytes.subarray(4, 8).toString()).toBe("ftyp");
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name:format=duration", "-of", "json", mp4.path], { encoding: "utf8" }));
    expect(probe.streams.map((stream: { codec_name: string }) => stream.codec_name)).toEqual(["h264", "aac"]);
    expect(Number(probe.format.duration)).toBeCloseTo(1, 1);
    const editorial = await downloadOption("OpenTimelineIO project");
    expect(editorial.name).toMatch(/-otio\.zip$/);
    expect(editorial.bytes.includes(Buffer.from("Timeline.1"))).toBe(true);
    expect(editorial.bytes.includes(Buffer.from("media/001-a-street-at-sunrise.webp"))).toBe(true);

    const finalCut = await downloadOption("Final Cut Pro XML");
    expect(finalCut.name).toMatch(/-fcpxml\.zip$/);
    expect(finalCut.bytes.includes(Buffer.from('<fcpxml version="1.9">'))).toBe(true);
    expect(finalCut.bytes.includes(Buffer.from("media/music.wav"))).toBe(true);

    const shared = await request.post("/api/reviews", { data: { projectId, label: "Client cut" } });
    expect(shared.status()).toBe(201);
    const { url, share } = await shared.json();
    const guest = await browser.newContext({ baseURL, httpCredentials: undefined });
    try {
      expect((await fetch(baseURL + "/api/studio")).status).toBe(401);
      const review = await guest.newPage();
      await review.goto(url);
      await expect(review.getByRole("heading", { name: /A street at sunrise/ })).toBeVisible();
      await review.getByPlaceholder("Add frame feedback…").fill("Hold the opening shot longer.");
      await review.getByRole("button", { name: "Post comment", exact: true }).click();
      await expect(review.getByText("Hold the opening shot longer.")).toBeVisible();
      const revoked = await request.patch("/api/reviews", { data: { action: "revoke", token: share.token } });
      expect(revoked.ok()).toBe(true);
      await review.reload();
      await expect(review.getByRole("heading", { name: "Review link unavailable" })).toBeVisible();
    } finally {
      await guest.close();
    }
  });
});
