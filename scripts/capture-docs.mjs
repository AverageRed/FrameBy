// Captures the screenshots used by the MDX documentation in app/docs.
// Run against a running Frameby instance with: node scripts/capture-docs.mjs
// Optional: DOCS_BASE_URL=http://localhost:3000 node scripts/capture-docs.mjs

import { chromium } from "@playwright/test";
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";

const BASE = process.env.DOCS_BASE_URL || "http://localhost:3005";
const OUT = "public/docs/images";
await mkdir(OUT, { recursive: true });

async function save(name, buffer) {
  const result = await sharp(buffer).webp({ quality: 84 }).toFile(`${OUT}/${name}.webp`);
  console.log(`${name}.webp  ${result.width}x${result.height}`);
  return result;
}

async function screenshot(page, name, options) {
  return save(name, await page.screenshot({ animations: "disabled", ...options }));
}

async function waitForImages(page) {
  await page.waitForFunction(() => Array.from(document.images).every((image) => image.complete), null, { timeout: 15000 });
}

async function hideDevUI(page) {
  await page.addStyleTag({ content: "nextjs-portal, .nextjs-portal { display: none !important; }" });
}

const demoProjects = [
  { id: "demo-product", name: "Aura S1 · Product Launch", folderId: null, shotCount: 3, hasShots: true, cover: "/storyboard/templates/product/shot-3.webp", updatedAt: "2026-11-24T12:40:07.365Z" },
  { id: "demo-signal", name: "The Hollow Signal", folderId: null, shotCount: 3, hasShots: true, cover: "/storyboard/shot-2.webp", updatedAt: "2026-11-23T18:12:00.000Z" },
  { id: "demo-kira", name: "Kira · Character Continuity", folderId: null, shotCount: 3, hasShots: true, cover: "/storyboard/templates/character/shot-2.webp", updatedAt: "2026-11-22T09:30:00.000Z" },
  { id: "demo-social", name: "9:16 Viral Hook Ad", folderId: null, shotCount: 3, hasShots: true, cover: "/storyboard/templates/social/shot-1.webp", updatedAt: "2026-11-20T15:05:00.000Z" },
  { id: "demo-nova", name: "Nova OS · Motion Launch", folderId: null, shotCount: 5, hasShots: true, cover: "/storyboard/templates/explainer/shot-3.webp", updatedAt: "2026-11-18T11:45:00.000Z" },
];

const demoFolders = [];

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
let projectId = "";
let shareToken = "";

try {
  const created = await fetch(`${BASE}/api/projects`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Aura S1 · Product Launch", template: "product", folderId: null }),
  });
  if (!created.ok) throw new Error(`Could not create demo project: ${await created.text()}`);
  projectId = (await created.json()).id;

  // Dashboard and template gallery use curated data so the screenshots are readable.
  const dashContext = await browser.newContext({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 1.5, baseURL: BASE });
  await dashContext.route("**/api/projects", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ projects: demoProjects, folders: demoFolders }) })
      : route.continue());
  await dashContext.route("**/api/openrouter*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ available: false, mockAvailable: false }) }));
  const dash = await dashContext.newPage();
  dash.setDefaultTimeout(30000);
  await dash.goto("/");
  await hideDevUI(dash);
  await dash.waitForSelector(".dashboard-project-card");
  await waitForImages(dash);
  await screenshot(dash, "dashboard");
  await dash.getByRole("button", { name: "Browse starter templates" }).click();
  await dash.waitForSelector("#dashboard-templates");
  await waitForImages(dash);
  await screenshot(dash, "new-project");
  await dashContext.close();

  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.5, baseURL: BASE });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(`/projects/${projectId}`);
  await hideDevUI(page);
  await page.waitForSelector(".node");
  await page.waitForTimeout(2500);
  await waitForImages(page);

  await screenshot(page, "studio-overview");
  await page.locator("#right-panel").screenshot({ animations: "disabled" }).then((buffer) => save("inspector", buffer));
  const plan = page.locator(".render-plan-panel").first();
  await plan.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await plan.screenshot({ animations: "disabled" }).then((buffer) => save("render-plan", buffer));

  await page.screenshot({ clip: { x: 0, y: 810, width: 1600, height: 190 }, animations: "disabled" }).then((buffer) => save("timeline", buffer));

  const reference = page.locator(".outline-row", { hasText: "Aura S1 · Product lock" }).first();
  if (await reference.count()) {
    await reference.click();
    await page.waitForTimeout(900);
    await screenshot(page, "references");
  }
  await page.getByRole("button", { name: "Reference library" }).click();
  await page.waitForTimeout(700);
  await screenshot(page, "library");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  const keyframe = page.locator(".outline-row", { hasText: "Silhouette reveal" }).first();
  if (await keyframe.count()) {
    await keyframe.click();
    await page.waitForTimeout(700);
  }
  const compare = page.getByRole("button", { name: "Compare takes" }).first();
  if (await compare.count()) {
    await compare.click();
    await page.waitForSelector("#take-form");
    await screenshot(page, "compare-takes");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }

  await page.locator("#settings-top").click();
  await page.waitForSelector("#dialog[open] #settings-form");
  await screenshot(page, "settings-connection");
  await page.getByRole("tab", { name: "Models" }).click();
  await page.waitForTimeout(300);
  await screenshot(page, "settings-models");
  await page.getByRole("tab", { name: /Adapters/ }).click();
  await page.waitForTimeout(300);
  await screenshot(page, "settings-adapters");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);

  await page.locator("#export-top").click();
  await page.waitForSelector(".studio-export-dialog");
  await screenshot(page, "export-dialog");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);

  await page.keyboard.press("Control+k");
  await page.waitForSelector(".studio-command-dialog");
  await screenshot(page, "command-palette");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  await page.locator('button[aria-label="MCP and Agents"]').click();
  await page.getByRole("tab", { name: "Connect" }).click();
  await page.waitForSelector(".mcp-snippet");
  await screenshot(page, "mcp-connect");

  await page.goto("/login");
  await hideDevUI(page);
  await page.waitForSelector(".account-form");
  await screenshot(page, "login");

  await context.close();

  // Review page, with one pinned note so the feedback states are visible.
  const shareResponse = await fetch(`${BASE}/api/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId, groupId: null, label: "Client sign-off" }),
  });
  if (!shareResponse.ok) throw new Error(`Could not create review link: ${await shareResponse.text()}`);
  const shareJson = await shareResponse.json();
  shareToken = shareJson.share.token;

  const reviewData = await fetch(`${BASE}/api/reviews/${shareToken}`).then((response) => response.json());
  const firstShot = reviewData?.shots?.[0];
  if (firstShot) {
    await fetch(`${BASE}/api/reviews/${shareToken}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nodeId: firstShot.id,
        authorName: "Maya Chen",
        body: "Hold this frame one beat longer before the cut.",
        pinX: 0.52,
        pinY: 0.46,
        status: "comment",
      }),
    });
  }

  const reviewContext = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.5, baseURL: BASE });
  const review = await reviewContext.newPage();
  review.setDefaultTimeout(30000);
  await review.goto(`/review/${shareToken}`);
  await hideDevUI(review);
  await review.waitForSelector("text=Read-only client review");
  await waitForImages(review);
  await screenshot(review, "review");
  await reviewContext.close();

  await writeFile(`${OUT}/README.txt`, "Screenshots captured by scripts/capture-docs.mjs against a running Frameby instance.\n");
  console.log("Done.");
} finally {
  if (shareToken) {
    await fetch(`${BASE}/api/reviews`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "revoke", token: shareToken }),
    }).catch(() => {});
  }
  if (projectId) {
    await fetch(`${BASE}/api/projects`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: projectId, action: "delete" }),
    }).catch(() => {});
  }
  await browser.close();
}
