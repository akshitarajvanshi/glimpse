import { test, expect } from "@playwright/test";

test("landing has loaded imagery, working navigation, and no horizontal overflow", async ({ page }, info) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Keep the");
  await expect(page.locator(".hero-main-photo img")).toBeVisible();
  await expect.poll(() => page.locator(".hero-main-photo img").evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: `test-results/home-${info.project.name}.png`, fullPage: true });
  if (info.project.name === "mobile") await page.getByRole("button", { name: "Menu +" }).click();
  await page.getByRole("link", { name: "The galleries", exact: true }).click();
  await expect(page).toHaveURL(/sample-galleries/);
  expect(errors).toEqual([]);
});

test("sample collection tabs and accessible lightbox work", async ({ page }) => {
  await page.goto("/sample-galleries");
  await page.getByRole("button", { name: "Live music", exact: true }).click();
  await expect(page.getByRole("heading", { name: "After the encore." })).toBeVisible();
  await page.locator(".demo-tile").first().click();
  await expect(page.locator("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Next photograph" }).click();
  await expect(page.locator(".photo-dialog-bar")).toContainText("2 / 3");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).not.toBeVisible();
});

test("private pages require login and password recovery is reachable", async ({ page }) => {
  await page.goto("/guest-albums?email=someone@example.com");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL(/forgot-password/);
  await expect(page.getByRole("heading").first()).toBeVisible();
});
