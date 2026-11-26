import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("docs sidebar follows visible headings after navigation between pages with a Next section", async ({ page, baseURL }) => {
  const username = "docs_" + randomUUID().slice(0, 8);
  const signup = await page.request.post("/api/auth/sign-up/email", {
    headers: { Origin: baseURL! },
    data: { name: "Docs reader", username, email: username + "@example.test", password: "fixture-password-1234" },
  });
  expect(signup.ok(), await signup.text()).toBe(true);
  const duplicateKeys: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("same key")) duplicateKeys.push(message.text());
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/docs/projects");
  const toc = page.getByRole("complementary", { name: "On this page" });
  await expect(toc.getByRole("link", { name: "Next", exact: true })).toHaveCount(1);
  await page.locator('.docs-sidebar a[href="/docs/timeline"]').click();
  await expect(page).toHaveURL(/\/docs\/timeline$/);
  await expect(toc.getByRole("link", { name: "Next", exact: true })).toHaveCount(1);
  await toc.getByRole("link", { name: "Next", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/timeline#next$/);
  await expect(page.locator(".docs-prose h2#next:visible")).toBeInViewport();
  expect(duplicateKeys).toEqual([]);
});
