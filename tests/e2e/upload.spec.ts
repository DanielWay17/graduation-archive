import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url));

/**
 * Makes each test's copy of a photo unique, so the duplicate check does not refuse
 * the same photo uploaded by another browser. The extra bytes are ignored by decoders:
 * after the end marker for JPEG and PNG, and as an empty "free" box for HEIC.
 */
function unique(bytes: Buffer, kind: "jpeg" | "png" | "heic", tag: string) {
  const payload = Buffer.from(`${tag}-${Date.now()}-${Math.random()}`);
  if (kind === "heic") {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(8 + payload.length, 0);
    header.write("free", 4, "ascii");
    return Buffer.concat([bytes, header, payload]);
  }
  return Buffer.concat([bytes, payload]);
}

test("a visitor uploads JPEG, rotated JPEG, PNG and HEIC photos", async ({ page }, info) => {
  const tag = `E2E ${info.project.name}`;
  await page.goto("/upload");

  // The picker is enabled once the page's script has loaded; files chosen earlier would be ignored.
  const picker = page.locator('input[type="file"]');
  await expect(picker).toBeEnabled();
  await picker.setInputFiles([
    { name: "landscape.jpg", mimeType: "image/jpeg", buffer: unique(fixture("landscape.jpg"), "jpeg", tag) },
    { name: "IMG_0001.JPG", mimeType: "image/jpeg", buffer: unique(fixture("portrait-exif6.jpg"), "jpeg", tag) },
    { name: "screenshot.png", mimeType: "image/png", buffer: unique(fixture("screenshot.png"), "png", tag) },
    { name: "IMG_0002.HEIC", mimeType: "image/heic", buffer: unique(fixture("iphone.heic"), "heic", tag) },
  ]);

  // The button appears once the page has read the files.
  const upload = page.getByRole("button", { name: "Upload 4 photos" });
  await expect(upload).toBeEnabled();
  await page.getByLabel(/Your name/).fill(tag);
  await upload.click();

  // The status bar reports every photo uploaded and none failed.
  await expect(page.getByText(/4 uploaded/)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/need attention/)).toHaveCount(0);

  // The photos appear in the public album, credited to this visitor, and their images load.
  await page.getByRole("link", { name: "See album" }).click();
  const mine = page.locator("figure").filter({ hasText: `Shared by ${tag}` });
  await expect(mine).toHaveCount(4);
  for (const img of await mine.locator("img").all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }

  // The iPhone portrait photo is stored upright (taller than wide).
  const shapes = await mine.locator("img").evaluateAll((els: HTMLImageElement[]) => els.map((el) => el.naturalHeight > el.naturalWidth));
  expect(shapes.filter(Boolean)).toHaveLength(1);
});
