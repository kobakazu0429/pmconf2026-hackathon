// Browser-only camera helpers. Photos never leave the device: nothing here talks to a server.

export type Facing = "environment" | "user";

export function cameraSupported(): boolean {
  return window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function";
}

// A specific lens (deviceId) wins over the facing direction
export interface CameraTarget {
  facing: Facing;
  deviceId?: string;
}

export function openCamera({ facing, deviceId }: CameraTarget): Promise<MediaStream> {
  // 4:3 matches phone sensors, so the 3:4 viewfinder keeps the full field of view
  const size = { width: { ideal: 1920 }, height: { ideal: 1440 } };
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: deviceId
      ? { deviceId: { exact: deviceId }, ...size }
      : // `ideal` falls back to whatever camera exists (e.g. a PC webcam) instead of failing
        { facingMode: { ideal: facing }, ...size },
  });
}

export function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

// Labels are only filled in after camera permission is granted.
// iPhone: "Back Camera", "Back Ultra Wide Camera" (or 背面… in Japanese); Android Chrome: "camera2 0, facing back".
const BACK_CAMERA_LABEL = /back|rear|environment|背面/i;

export async function listCameras(): Promise<{ count: number; backIds: string[] }> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cameras = devices.filter((d) => d.kind === "videoinput");
  return {
    count: cameras.length,
    backIds: cameras.filter((d) => BACK_CAMERA_LABEL.test(d.label)).map((d) => d.deviceId),
  };
}

// ---- Zoom ----

export interface ZoomRange {
  min: number;
  max: number;
}

// Used when the camera itself cannot zoom (PC webcams, Firefox, iOS before Safari 17):
// the viewfinder is scaled with CSS and the photo is cropped to match.
export const DIGITAL_ZOOM_RANGE: ZoomRange = { min: 1, max: 4 };

// The camera's own zoom, if the browser exposes it.
// Safari 17+ on iPhones with an ultra-wide lens reports min 0.5: 0.5 is the ultra-wide lens and 1 the
// main lens, and iOS switches lenses by itself as the zoom changes. Chrome on Android reports min 1.
export function nativeZoomRange(track: MediaStreamTrack): ZoomRange | null {
  if (typeof track.getCapabilities !== "function") return null;
  const zoom = track.getCapabilities().zoom;
  if (!zoom || typeof zoom.min !== "number" || typeof zoom.max !== "number") return null;
  if (!(zoom.max > zoom.min)) return null;
  return { min: zoom.min, max: zoom.max };
}

export function clampZoom(zoom: number, range: ZoomRange): number {
  if (!Number.isFinite(zoom)) return range.min;
  return Math.min(range.max, Math.max(range.min, zoom));
}

// Preset buttons over the viewfinder. Zooming in past 1.0 is done by pinch (or the wheel on a PC).
export const ZOOM_PRESETS = [0.5, 0.9, 1.0];

// The presets this camera can reach. 0.5 and 0.9 need an ultra-wide lens; a camera whose widest
// setting lies between them (e.g. 0.6) gets that value instead of 0.5.
export function zoomStops(range: ZoomRange): number[] {
  const fits = (z: number) => z >= range.min - 1e-6 && z <= range.max + 1e-6;
  const stops = ZOOM_PRESETS.filter(fits);
  const widest = ZOOM_PRESETS[0] ?? 1;
  if (!fits(widest) && range.min > widest && range.min < 0.9 - 0.05) stops.unshift(range.min);
  return stops.length > 0 ? stops : [range.min];
}

// "0.5", "0.9", "1.0", "2.4" … "10"
export function formatZoom(zoom: number): string {
  return zoom >= 9.95 ? String(Math.round(zoom)) : (Math.round(zoom * 10) / 10).toFixed(1);
}

// For the large read-out while zooming: two decimals unless the value is a round tenth
export function formatZoomPrecise(zoom: number): string {
  const hundredths = Math.round(zoom * 100);
  return hundredths % 10 === 0 ? formatZoom(zoom) : (hundredths / 100).toFixed(2);
}

export function cameraErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name;
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "カメラの使用が許可されていません。ブラウザの設定でこのサイトにカメラを許可してください。";
    case "NotFoundError":
    case "OverconstrainedError":
      return "使えるカメラが見つかりません。";
    case "NotReadableError":
    case "AbortError":
      return "カメラを起動できません。ほかのアプリがカメラを使っていないか確認してください。";
    default:
      return "カメラを起動できませんでした。";
  }
}

// Draws the centre of the current video frame at `aspect` (width / height): the same region that
// `object-fit: cover` shows in the viewfinder, so the photo matches what was on screen.
// `digitalZoom` crops further into the centre, matching the CSS scale on the viewfinder.
export function captureCanvas(
  video: HTMLVideoElement,
  aspect: number,
  mirror: boolean,
  digitalZoom = 1,
): HTMLCanvasElement {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh || !Number.isFinite(aspect) || aspect <= 0) {
    throw new Error("camera is not ready");
  }

  let sw = vw;
  let sh = vw / aspect;
  if (sh > vh) {
    sh = vh;
    sw = vh * aspect;
  }
  const zoom = Math.max(1, digitalZoom);
  sw /= zoom;
  sh /= zoom;
  const sx = (vw - sw) / 2;
  const sy = (vh - sh) / 2;

  const canvas = document.createElement("canvas");
  // Keep the unzoomed size so every photo has the same resolution, like a phone's digital zoom
  canvas.width = Math.round(sw * zoom);
  canvas.height = Math.round(sh * zoom);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas is not available");
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// pmconf2026_20261218_143205.jpg, or pmconf2026_20261218_143205_compare.jpg for the side-by-side image
export function photoFileName(date = new Date(), suffix = ""): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}`;
  const time = `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return `pmconf2026_${day}_${time}${suffix}.jpg`;
}

// On iPhone and iPad a download lands in the Files app. The share sheet's "画像を保存"
// is the only way a web page can put a photo in the Photos app.
export function savesViaShareSheet(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export type SaveResult = "shared" | "downloaded" | "cancelled";

export async function savePhoto(file: File): Promise<SaveResult> {
  if (savesViaShareSheet() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if ((error as { name?: string }).name === "AbortError") return "cancelled";
      // Any other failure: fall back to a plain download below
    }
  }
  downloadFile(file);
  return "downloaded";
}

function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking right away can cancel the download in some browsers
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
