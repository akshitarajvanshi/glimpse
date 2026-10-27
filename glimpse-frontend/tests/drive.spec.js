import { test, expect } from "@playwright/test";

for (const scenario of ["success", "cancel", "partial failure"]) {
  test(`Google Drive import: ${scenario}`, async ({ page }) => {
    test.setTimeout(90000);
    let uploads = 0;
    await page.addInitScript(() => sessionStorage.setItem("glimpse_token", "test-token"));
    await page.route("**/auth/me", route => route.fulfill({ json: { id: "creator", name: "Creator" } }));
    await page.route("**/events/drive-test", route => route.request().isNavigationRequest() ? route.continue() : route.fulfill({ json: { id: "drive-test", name: "Drive test", privacy_mode: "private", invite_slug: "test" } }));
    await page.route("**/events/drive-test/photos", async route => {
      if (route.request().method() === "POST") {
        expect(route.request().postDataBuffer().toString()).toContain("original-photo-bytes");
        uploads++;
        await route.fulfill({ json: [] });
      } else {
        await route.fulfill({ json: uploads ? [{ id: "photo", original_filename: "original.jpg", file_path: "original.jpg", indexing_status: "done" }] : [] });
      }
    });
    await page.route("https://apis.google.com/js/api.js", route => route.fulfill({
      contentType: "application/javascript",
      body: `window.gapi = { load: (_, options) => options.callback() };
        class DocsView { setMimeTypes() {} }
        class PickerBuilder {
          setDeveloperKey() { return this; } setOAuthToken() { return this; }
          setAppId() { return this; } setOrigin() { return this; }
          addView() { return this; } enableFeature() { return this; }
          setCallback(callback) { this.callback = callback; return this; }
          build() { return { setVisible: () => this.callback(${JSON.stringify(scenario === "cancel" ? { action: "cancel" } : { action: "picked", docs: [{ id: "good", name: "original.jpg", mimeType: "image/jpeg" }, ...(scenario === "partial failure" ? [{ id: "bad", name: "unavailable.jpg" }] : [])] })}) }; }
        }
        window.google = { ...window.google, picker: { DocsView, PickerBuilder,
          ViewId: { DOCS_IMAGES: "images" }, Feature: { MULTISELECT_ENABLED: "multi" },
          Action: { PICKED: "picked", CANCEL: "cancel" }, Response: { DOCUMENTS: "docs" },
          Document: { ID: "id", NAME: "name", MIME_TYPE: "mimeType" } } };`,
    }));
    await page.route("https://accounts.google.com/gsi/client", route => route.fulfill({ contentType: "application/javascript", body: `window.google = { ...window.google, accounts: { oauth2: { initTokenClient: options => ({ requestAccessToken: () => options.callback({ access_token: "drive-token" }) }) } } };` }));
    await page.route("https://www.googleapis.com/drive/v3/files/*?*", route => {
      expect(route.request().headers().authorization).toBe("Bearer drive-token");
      return route.fulfill({ status: route.request().url().includes("/bad?") ? 403 : 200, contentType: "image/jpeg", body: "original-photo-bytes" });
    });
    await page.goto("/events/drive-test");
    const button = page.getByRole("button", { name: "Upload from Google Drive", exact: true });
    await button.click();
    await expect(button).toBeEnabled({ timeout: 30000 });
    expect(uploads).toBe(scenario === "cancel" ? 0 : 1);
    if (scenario !== "cancel") {
      await expect(page.getByRole("status")).toContainText("Imported 1 photo");
      await expect(page.getByAltText("original.jpg")).toHaveCount(1);
    }
    if (scenario === "partial failure") await expect(page.getByRole("alert")).toContainText("unavailable.jpg");
    else await expect(page.getByRole("alert")).toHaveCount(0);
  });
}
