/**
 * Runs in the browser before upload:
 *   - fingerprints the original (SHA-256) so the server can refuse duplicates,
 *   - makes a display image (max 2560 px) and a thumbnail (max 800 px),
 *   - converts HEIC (iPhone) photos in any browser.
 * Re-encoding through a canvas writes no EXIF, so GPS location never leaves the device.
 * File type and size rules live in image-rules.ts (shared with the server render).
 */

const FULL_EDGE = 2560;
const THUMB_EDGE = 800;

export type ProcessedImage = {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
  contentHash: string;
};

async function sha256Hex(file: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A decoded picture ready to draw on a canvas, whichever way it was decoded. */
type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

const UNREADABLE = "This photo could not be opened. Please try a JPEG or PNG copy of it.";

const fromBitmap = (bitmap: ImageBitmap): Decoded => ({
  source: bitmap,
  width: bitmap.width,
  height: bitmap.height,
  release: () => bitmap.close(),
});

/** HEIC/HEIF by type, name, or the "ftyp" brand in the first bytes (some phones leave the type empty). */
async function isHeic(file: File) {
  if (/^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) return true;
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const box = String.fromCharCode(...head.subarray(4, 12));
  return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(box);
}

/** Safari decodes some formats in <img> that createImageBitmap refuses. */
function decodeWithImg(file: Blob): Promise<Decoded> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  return img.decode().then(
    () => {
      if (!img.naturalWidth) throw new Error("empty image");
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
    },
    (error) => {
      URL.revokeObjectURL(url);
      throw error;
    },
  );
}

/**
 * Tries the fast built-in decoders first, then converts HEIC (the iPhone camera's
 * default format) with libheif, which is only downloaded when a HEIC photo needs it.
 */
async function decode(file: File): Promise<Decoded> {
  try {
    return fromBitmap(await createImageBitmap(file, { imageOrientation: "from-image" }));
  } catch {}
  try {
    // Older Safari rejects the options object; it applies EXIF orientation by itself.
    return fromBitmap(await createImageBitmap(file));
  } catch {}
  try {
    return await decodeWithImg(file);
  } catch {}
  if (await isHeic(file)) {
    try {
      const { heicTo } = await import("heic-to/csp");
      return fromBitmap(await heicTo({ blob: file, type: "bitmap" }));
    } catch {}
  }
  throw new Error(UNREADABLE);
}

async function encode(image: Decoded, maxEdge: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare the image.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image.source, 0, 0, width, height);
  const toBlob = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // Some browsers (older Safari) cannot write WebP and silently return PNG; use JPEG then.
  let blob = await toBlob("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg");
  if (!blob) throw new Error("Could not prepare the image.");
  canvas.width = canvas.height = 0; // free memory on mobile
  return { blob, width, height };
}

async function processNow(file: File): Promise<ProcessedImage> {
  const [contentHash, image] = await Promise.all([sha256Hex(file), decode(file)]);
  try {
    const full = await encode(image, FULL_EDGE, 0.86);
    const thumb = await encode(image, THUMB_EDGE, 0.8);
    return { full: full.blob, thumb: thumb.blob, width: full.width, height: full.height, contentHash };
  } finally {
    image.release();
  }
}

// One photo at a time: a full-size iPhone photo takes 50–200 MB once decoded, and
// Safari on iPhone reloads the page when it runs out of memory. Uploads still overlap.
let queue: Promise<unknown> = Promise.resolve();

export function processImage(file: File): Promise<ProcessedImage> {
  const run = queue.then(() => processNow(file));
  queue = run.catch(() => undefined);
  return run;
}
