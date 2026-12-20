// Image work in the browser: thumbnails, uploaded reference photos, and the side-by-side image.
// Nothing here talks to a server.

import type { NewPhoto } from "./library";

// Photos in the app are 3:4 (portrait), like the viewfinder
export const PHOTO_ASPECT = 3 / 4;
const THUMB_MAX_SIDE = 360;
// Uploaded references are scaled down to this; the overlay never needs more
const UPLOAD_MAX_SIDE = 2048;
// iOS Safari refuses canvases larger than about 16.7 million pixels
const MAX_CANVAS_PIXELS = 16_000_000;

export function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("failed to encode the image"))),
      "image/jpeg",
      quality,
    );
  });
}

function newCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas is not available");
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

// Decodes with an <img>, which applies the photo's EXIF rotation (phones store many photos sideways)
export async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Drawable = HTMLCanvasElement | HTMLImageElement;

function sizeOf(source: Drawable): { width: number; height: number } {
  return source instanceof HTMLImageElement
    ? { width: source.naturalWidth, height: source.naturalHeight }
    : { width: source.width, height: source.height };
}

export function makeThumb(source: Drawable): Promise<Blob> {
  const { width, height } = sizeOf(source);
  const scale = Math.min(1, THUMB_MAX_SIDE / Math.max(width, height));
  const { canvas, ctx } = newCanvas(width * scale, height * scale);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvasToJpeg(canvas, 0.8);
}

/** A photo taken in the app, from the canvas it was drawn on */
export async function photoFromCanvas(canvas: HTMLCanvasElement): Promise<NewPhoto> {
  const [blob, thumb] = await Promise.all([canvasToJpeg(canvas), makeThumb(canvas)]);
  return { blob, thumb, width: canvas.width, height: canvas.height, source: "camera" };
}

/** An uploaded reference photo: upright, at most 2048px on its long side, as JPEG */
export async function photoFromFile(file: Blob): Promise<NewPhoto> {
  const img = await loadImage(file);
  const { width, height } = sizeOf(img);
  if (!width || !height) throw new Error("the image has no size");
  const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(width, height));
  const { canvas, ctx } = newCanvas(width * scale, height * scale);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const [blob, thumb] = await Promise.all([canvasToJpeg(canvas, 0.9), makeThumb(canvas)]);
  return { blob, thumb, width: canvas.width, height: canvas.height, source: "upload" };
}

// The centre part of a `width` x `height` image with the given aspect, like `object-fit: cover`
export function coverCrop(width: number, height: number, aspect: number) {
  let sw = width;
  let sh = width / aspect;
  if (sh > height) {
    sh = height;
    sw = height * aspect;
  }
  return { sx: (width - sw) / 2, sy: (height - sh) / 2, sw, sh };
}

/**
 * お手本 (left) and the shot (right) side by side, both cut to 3:4 the way the viewfinder showed
 * them, at the shot's height.
 */
export async function composeSideBySide(reference: Blob, shot: Blob): Promise<Blob> {
  const [left, right] = await Promise.all([loadImage(reference), loadImage(shot)]);
  let height = sizeOf(right).height;
  let width = height * PHOTO_ASPECT;
  const pixels = width * 2 * height;
  if (pixels > MAX_CANVAS_PIXELS) {
    const scale = Math.sqrt(MAX_CANVAS_PIXELS / pixels);
    height *= scale;
    width *= scale;
  }
  width = Math.round(width);
  height = Math.round(height);
  const { canvas, ctx } = newCanvas(width * 2, height);
  [left, right].forEach((img, i) => {
    const size = sizeOf(img);
    const { sx, sy, sw, sh } = coverCrop(size.width, size.height, PHOTO_ASPECT);
    ctx.drawImage(img, sx, sy, sw, sh, i * width, 0, width, height);
  });
  return canvasToJpeg(canvas);
}
