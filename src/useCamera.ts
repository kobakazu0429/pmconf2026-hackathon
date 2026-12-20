import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import {
  DIGITAL_ZOOM_RANGE,
  cameraErrorMessage,
  cameraSupported,
  clampZoom,
  listCameras,
  nativeZoomRange,
  openCamera,
  stopStream,
  type ZoomRange,
} from "./camera";
import { zoomStats } from "./zoomStats";

// Measured on an iPhone (iOS 18.5, Safari): the camera sends no frames for about 0.2 s after every
// zoom change, and none at all while changes keep coming. So during a pinch the page zooms the live
// picture itself (CSS), and the camera's own zoom is changed only a few times: when the pinch
// rests or ends, and when the page alone cannot show what is asked for.

// The pinch must rest this long before the camera itself zooms to the requested value
const COMMIT_IDLE_MS = 250;
// Zooming out past what the camera shows: the camera goes this much wider than asked, in one step,
// so the rest of the pinch can follow with CSS
const WIDEN_FACTOR = 2;
// Zooming in: past this much enlargement the camera catches up (to the requested zoom / 1.5)
const MAX_LIVE_SCALE = 3;
const CATCH_UP_FACTOR = 1.5;
// A camera that keeps sending frames while it zooms: frames already on their way still show the
// old zoom, so the page keeps its enlargement for this many frames
const HANDOFF_FRAMES = 3;
// A gap this many frame intervals long means the camera paused for the zoom change; the first
// frame after the pause already shows the new zoom
const PAUSE_INTERVALS = 2.5;
const HANDOFF_TIMEOUT_MS = 1000;

type HandOffReason = "pause" | "frames" | "timeout";
interface FrameWaiter {
  since: number;
  frames: number;
  resolve: (how: HandOffReason) => void;
}

export type CameraStatus =
  | { kind: "starting" }
  | { kind: "ready" }
  | { kind: "error"; message: string };

export interface ZoomDebug {
  label: string;
  mode: "native" | "digital";
  capabilities: string;
  applied: number;
  lastError: string | null;
}

export interface Camera {
  status: CameraStatus;
  /** True when the preview (and the saved photo) should be flipped, i.e. a selfie camera */
  mirrored: boolean;
  retry: () => void;

  /** The zoom the user asked for; the viewfinder shows it immediately */
  zoom: number;
  zoomRange: ZoomRange;
  /**
   * How much the page enlarges the live picture on top of the camera's own zoom: during a pinch it
   * does all of the zooming, and it covers the camera's catching up afterwards. Never below 1.
   */
  viewScale: number;
  /**
   * "live" (pinch, wheel): the page follows at once and the camera zooms once the gesture rests.
   * "now" (buttons): the camera zooms straight away.
   */
  setZoom: (zoom: number, how?: "live" | "now") => void;
  /** The gesture is over: zoom the camera itself now instead of after the rest period */
  commitZoom: () => void;
  /** Latest requested zoom, for gestures that run between renders */
  getZoom: () => number;
  /** Resolves once the camera has reached the requested zoom (or given up) */
  zoomSettled: () => Promise<void>;
  /** Crop factor for the photo at this moment: the part of the zoom the camera did not do */
  captureScale: () => number;

  /** Back lenses to step through when the camera cannot reach the ultra-wide lens by zooming (Android) */
  lens: { index: number; count: number } | null;
  nextLens: () => void;

  debug: ZoomDebug;
}

// Streams the back camera into `videoRef` while the page is visible and `active` (the camera screen
// is showing), and releases it otherwise, so the camera light goes off when it is not in use.
export function useCamera(videoRef: RefObject<HTMLVideoElement | null>, active = true): Camera {
  const [status, setStatus] = useState<CameraStatus>({ kind: "starting" });
  const [lensId, setLensId] = useState<string | null>(null);
  const [mirrored, setMirrored] = useState(false);
  const [backIds, setBackIds] = useState<string[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [visible, setVisible] = useState(true);
  const [attempt, setAttempt] = useState(0);

  const [zoom, setZoomState] = useState(1);
  const [applied, setApplied] = useState(1);
  const [zoomRange, setZoomRange] = useState<ZoomRange>(DIGITAL_ZOOM_RANGE);
  const [nativeZoom, setNativeZoom] = useState(false);
  const [debug, setDebug] = useState<Omit<ZoomDebug, "mode" | "applied">>({
    label: "",
    capabilities: "",
    lastError: null,
  });

  const trackRef = useRef<MediaStreamTrack | null>(null);
  const rangeRef = useRef<ZoomRange>(DIGITAL_ZOOM_RANGE);
  const nativeRef = useRef(false);
  const zoomTarget = useRef(1);
  // The camera's own zoom as shown on screen (1 when it cannot zoom); the page enlarges by zoom / this
  const appliedRef = useRef(1);
  // The camera's own zoom as last reported (may not be on screen yet), and where it should go
  const cameraAt = useRef(1);
  const cameraGoal = useRef(1);
  const commitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // When the last camera frame was shown, the usual time between frames, and when the camera last
  // came back from a pause; checked on every frame by the hand-offs waiting in frameWaiters
  const frameClock = useRef({ last: 0, interval: 33, resumedAt: 0 });
  const frameWaiters = useRef<FrameWaiter[]>([]);
  const pumping = useRef<Promise<void> | null>(null);
  const handOffSeq = useRef(0);
  const handOffDone = useRef(0);
  const lastHandOff = useRef<Promise<void> | null>(null);

  const fallBackToDigital = useCallback((reason: string) => {
    clearTimeout(commitTimer.current);
    nativeRef.current = false;
    rangeRef.current = DIGITAL_ZOOM_RANGE;
    appliedRef.current = 1;
    zoomTarget.current = clampZoom(zoomTarget.current, DIGITAL_ZOOM_RANGE);
    setNativeZoom(false);
    setZoomRange(DIGITAL_ZOOM_RANGE);
    setApplied(1);
    setZoomState(zoomTarget.current);
    setDebug((d) => ({ ...d, lastError: reason }));
  }, []);

  // Resolves, inside the callback of the frame that shows it, when frames at a camera zoom asked
  // for at `since` are probably on screen: the first frame after a pause (a camera that stops while
  // it zooms), or a few frames later (one that keeps running).
  const waitForZoomedFrames = useCallback(
    (since: number): Promise<HandOffReason> =>
      new Promise((resolve) => {
        const waiter: FrameWaiter = {
          since,
          frames: 0,
          resolve: (how) => {
            clearTimeout(timer);
            frameWaiters.current = frameWaiters.current.filter((w) => w !== waiter);
            resolve(how);
          },
        };
        const timer = setTimeout(() => waiter.resolve("timeout"), HANDOFF_TIMEOUT_MS);
        // Already back from the pause before the camera answered
        if (frameClock.current.resumedAt > since) waiter.resolve("pause");
        else frameWaiters.current = [...frameWaiters.current, waiter];
      }),
    [],
  );

  // Once frames at `actual` zoom are on screen, the page drops the enlargement it was adding
  // (dropping it earlier shows old frames unzoomed, and the picture jumps back and forth).
  // Runs beside the pump, so the next camera step does not wait for it.
  const handOff = useCallback(
    async (track: MediaStreamTrack, actual: number, askedAt: number): Promise<void> => {
      const seq = ++handOffSeq.current;
      const started = performance.now();
      await waitForZoomedFrames(askedAt);
      zoomStats.handOff(performance.now() - started);
      // Hand-offs finish in the order they started; a newer one must never be overwritten
      if (trackRef.current !== track || seq < handOffDone.current) return;
      handOffDone.current = seq;
      appliedRef.current = actual;
      // Now, before this frame is painted: a frame later the new picture would show with the old
      // enlargement for a moment
      flushSync(() => setApplied(actual));
    },
    [waitForZoomedFrames],
  );

  // Moves the camera's own zoom to cameraGoal, one applyConstraints at a time; the newest goal wins.
  const pumpZoom = useCallback((): Promise<void> => {
    if (pumping.current) return pumping.current;
    const run = (async () => {
      let track: MediaStreamTrack | null = null;
      try {
        for (;;) {
          track = trackRef.current;
          const target = cameraGoal.current;
          if (!track || track.readyState !== "live" || !nativeRef.current) break;
          if (Math.abs(target - cameraAt.current) < 0.005) break;
          const started = performance.now();
          // Keep the constraints the camera was opened with; applyConstraints replaces them all
          await track.applyConstraints({ ...track.getConstraints(), advanced: [{ zoom: target }] });
          zoomStats.applied(performance.now() - started);
          if (trackRef.current !== track) break;
          const reported = track.getSettings().zoom;
          const actual = typeof reported === "number" ? reported : target;
          cameraAt.current = actual;
          // Not awaited: the next step must not wait for this one to reach the screen
          const shown = handOff(track, actual, started);
          lastHandOff.current = shown;

          // The camera would not go as wide as asked (e.g. 0.5 not honoured): make that its limit,
          // so the viewfinder never shows a shrunken picture
          if (target < 1 && actual > target + 0.02) {
            const range = { ...rangeRef.current, min: actual };
            rangeRef.current = range;
            setZoomRange(range);
            if (cameraGoal.current < actual) cameraGoal.current = actual;
            if (zoomTarget.current < actual) {
              zoomTarget.current = actual;
              setZoomState(actual);
            }
          }
          if (cameraGoal.current === target) break;
        }
      } catch (error) {
        // A camera that was switched or stopped meanwhile is not a zoom failure
        if (!track || trackRef.current !== track) return;
        // The browser claims zoom support but refuses it: zoom digitally instead
        fallBackToDigital(`applyConstraints: ${(error as Error)?.name ?? "error"}`);
      } finally {
        pumping.current = null;
      }
    })();
    pumping.current = run;
    return run;
  }, [fallBackToDigital, handOff]);

  const moveCamera = useCallback(
    (goal: number) => {
      cameraGoal.current = clampZoom(goal, rangeRef.current);
      void pumpZoom();
    },
    [pumpZoom],
  );

  const commitZoom = useCallback(() => {
    clearTimeout(commitTimer.current);
    if (nativeRef.current && Math.abs(cameraGoal.current - zoomTarget.current) >= 0.005) {
      moveCamera(zoomTarget.current);
    }
  }, [moveCamera]);

  const setZoom = useCallback(
    (next: number, how: "live" | "now" = "live") => {
      const z = clampZoom(next, rangeRef.current);
      if (z === zoomTarget.current) {
        if (how === "now") commitZoom();
        return;
      }
      zoomStats.requested();
      zoomTarget.current = z;
      setZoomState(z);
      if (!nativeRef.current) return;
      if (how === "now") {
        commitZoom();
        return;
      }
      // Live: the page shows the zoom itself; the camera moves only when the page cannot
      const goal = cameraGoal.current;
      if (z < goal - 0.005) {
        // Wider than the camera shows: only the camera can do that. Not below 1 while the pinch is
        // above 1: an iPhone switches to the ultra-wide lens there, which takes longer.
        const wider = z / WIDEN_FACTOR;
        moveCamera(Math.max(rangeRef.current.min, z >= 1 && wider < 1 ? 1 : wider));
      } else if (z / goal > MAX_LIVE_SCALE) {
        // Enlarged a lot: let the camera catch up, leaving room both ways
        moveCamera(z / CATCH_UP_FACTOR);
      }
      clearTimeout(commitTimer.current);
      commitTimer.current = setTimeout(commitZoom, COMMIT_IDLE_MS);
    },
    [commitZoom, moveCamera],
  );

  const getZoom = useCallback(() => zoomTarget.current, []);
  const zoomSettled = useCallback(async () => {
    // Settled = no step in flight and the last one is on screen
    for (;;) {
      const pump = pumping.current;
      const shown = lastHandOff.current;
      await Promise.all([pump, shown]);
      if (pumping.current === null && lastHandOff.current === shown) return;
    }
  }, []);
  const captureScale = useCallback(
    () => Math.max(1, zoomTarget.current / (nativeRef.current ? appliedRef.current : 1)),
    [],
  );

  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === "visible");
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  useEffect(() => {
    if (!visible || !active) return;
    if (!cameraSupported()) {
      setStatus({
        kind: "error",
        message:
          "このブラウザではカメラを使えません。HTTPS のページを最新のブラウザで開いてください。",
      });
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    setStatus({ kind: "starting" });

    void (async () => {
      try {
        const opened = await openCamera({ facing: "environment", deviceId: lensId ?? undefined });
        if (cancelled) {
          stopStream(opened);
          return;
        }
        stream = opened;
        const video = videoRef.current;
        if (!video) return;
        video.muted = true;
        video.srcObject = opened;
        await video.play();
        if (cancelled) return;

        const track = opened.getVideoTracks()[0];
        if (!track) throw new Error("no video track");
        trackRef.current = track;
        const settings = track.getSettings();

        const native = nativeZoomRange(track);
        const range = native ?? DIGITAL_ZOOM_RANGE;
        nativeRef.current = native !== null;
        rangeRef.current = range;
        appliedRef.current = native ? (settings.zoom ?? 1) : 1;
        cameraAt.current = appliedRef.current;
        cameraGoal.current = appliedRef.current;
        setNativeZoom(native !== null);
        setZoomRange(range);
        setApplied(appliedRef.current);
        setDebug({
          label: track.label,
          capabilities: JSON.stringify(track.getCapabilities?.().zoom ?? null),
          lastError: null,
        });
        // Reopening (after a tab switch or another screen) keeps the zoom; a new lens starts at 1
        const z = clampZoom(zoomTarget.current, range);
        zoomTarget.current = z;
        setZoomState(z);
        if (native && z !== appliedRef.current) moveCamera(z);

        // Frame clock: when the last frame was shown and the usual gap, to spot zoom pauses
        frameClock.current = { last: 0, interval: 1000 / (settings.frameRate || 30), resumedAt: 0 };
        if (typeof video.requestVideoFrameCallback === "function") {
          const tick = (now: number) => {
            if (cancelled || video.srcObject !== opened) return;
            const clock = frameClock.current;
            const gap = now - clock.last;
            if (clock.last && gap > PAUSE_INTERVALS * clock.interval) clock.resumedAt = now;
            // Pauses are not part of the usual gap
            else if (clock.last) clock.interval = clock.interval * 0.9 + gap * 0.1;
            clock.last = now;
            for (const waiter of frameWaiters.current) {
              waiter.frames += 1;
              if (clock.resumedAt > waiter.since) waiter.resolve("pause");
              else if (waiter.frames >= HANDOFF_FRAMES) waiter.resolve("frames");
            }
            video.requestVideoFrameCallback(tick);
          };
          video.requestVideoFrameCallback(tick);
        }

        // PC webcams usually report no facingMode; treat them like a selfie camera
        setMirrored(settings.facingMode !== "environment");
        setCurrentId(settings.deviceId ?? null);
        setStatus({ kind: "ready" });

        // Device labels and counts are only reliable after permission is granted
        const cameras = await listCameras();
        if (cancelled) return;
        setBackIds(cameras.backIds);
      } catch (error) {
        if (cancelled) return;
        setStatus({ kind: "error", message: cameraErrorMessage(error) });
      }
    })();

    return () => {
      cancelled = true;
      trackRef.current = null;
      if (stream) stopStream(stream);
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };
  }, [lensId, visible, active, attempt, videoRef, moveCamera]);

  const resetZoom = useCallback(() => {
    clearTimeout(commitTimer.current);
    zoomTarget.current = 1;
    setZoomState(1);
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Offer lens stepping only on the back camera, and only when zooming cannot reach a wider lens
  const lensIndex = currentId ? backIds.indexOf(currentId) : -1;
  const lensAvailable =
    backIds.length > 1 && lensIndex !== -1 && !(nativeZoom && zoomRange.min < 1);

  const nextLens = useCallback(() => {
    if (backIds.length < 2) return;
    const from = currentId ? backIds.indexOf(currentId) : -1;
    resetZoom();
    setLensId(backIds[(from + 1) % backIds.length] ?? null);
  }, [backIds, currentId, resetZoom]);

  return {
    status,
    mirrored,
    retry,
    zoom,
    zoomRange,
    // Never below 1: a shrunken picture would leave dark bands inside the frame
    viewScale: Math.max(1, zoom / (nativeZoom ? applied : 1)),
    setZoom,
    commitZoom,
    getZoom,
    zoomSettled,
    captureScale,
    lens: lensAvailable ? { index: lensIndex, count: backIds.length } : null,
    nextLens,
    debug: { ...debug, mode: nativeZoom ? "native" : "digital", applied },
  };
}
