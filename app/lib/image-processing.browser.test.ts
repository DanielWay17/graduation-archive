import { describe, expect, it } from "vitest";
import { processImage } from "./image-processing.client";
import landscapeUrl from "../../tests/fixtures/landscape.jpg?url";
import portraitUrl from "../../tests/fixtures/portrait-exif6.jpg?url";
import pngUrl from "../../tests/fixtures/screenshot.png?url";
import heicUrl from "../../tests/fixtures/iphone.heic?url";

async function fixture(url: string, name: string, type: string) {
  const blob = await (await fetch(url)).blob();
  return new File([blob], name, { type });
}

/** First bytes tell the real format, whatever the Blob's type says. */
async function sniff(blob: Blob) {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8) return "jpeg";
  if (String.fromCharCode(...b.subarray(8, 12)) === "WEBP") return "webp";
  return "other";
}

async function expectUploadable(file: File, width: number, height: number) {
  const out = await processImage(file);
  expect({ width: out.width, height: out.height }).toEqual({ width, height });
  expect(["jpeg", "webp"]).toContain(await sniff(out.full));
  expect(["jpeg", "webp"]).toContain(await sniff(out.thumb));
  expect(out.thumb.size).toBeLessThan(out.full.size);
  expect(out.contentHash).toMatch(/^[0-9a-f]{64}$/);
  return out;
}

describe("processImage", () => {
  it("prepares a JPEG", async () => {
    await expectUploadable(await fixture(landscapeUrl, "landscape.jpg", "image/jpeg"), 1600, 1200);
  });

  it("turns an iPhone portrait photo upright (EXIF orientation)", async () => {
    await expectUploadable(await fixture(portraitUrl, "IMG_0001.jpg", "image/jpeg"), 1200, 1600);
  });

  it("prepares a PNG screenshot", async () => {
    await expectUploadable(await fixture(pngUrl, "screenshot.png", "image/png"), 900, 600);
  });

  it("prepares an iPhone HEIC photo", async () => {
    await expectUploadable(await fixture(heicUrl, "IMG_0002.HEIC", "image/heic"), 1600, 1200);
  });

  it("prepares a HEIC photo whose type the browser left empty", async () => {
    await expectUploadable(await fixture(heicUrl, "IMG_0003.HEIC", ""), 1600, 1200);
  });

  it("shrinks a large photo to 2560 px on the long side", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 6000;
    canvas.height = 4000;
    canvas.getContext("2d")!.fillRect(0, 0, 10, 10);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.8));
    await expectUploadable(new File([blob], "big.jpg", { type: "image/jpeg" }), 2560, 1707);
  });
});
