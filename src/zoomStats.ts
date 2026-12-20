// Numbers for the ?debug panel: what happened during the current / last pinch, and the frame
// rates right now. Plain variables, no React state: the zoom pump and the frame callbacks update
// them, and the panel reads them twice a second.

// A pinch ends when nothing asked for a new zoom for this long
const IDLE_MS = 400;
const emptyPinch = () => ({
  start: 0,
  end: 0,
  requests: 0,
  applies: 0,
  applyMsSum: 0,
  applyMsMax: 0,
  handOffs: 0,
  handOffMsSum: 0,
  handOffMsMax: 0,
  videoFrames: 0,
  videoGapMax: 0,
  pageFrames: 0,
  pageGapMax: 0,
  videoLast: 0,
  pageLast: 0,
});

let pinch = emptyPinch();
// Frame times of the last second
const videoTimes: number[] = [];
const pageTimes: number[] = [];
let presentedFirst = 0;
let presentedLast = 0;
let presentedCallbacks = 0;

const pinching = (now: number) => pinch.requests > 0 && now - pinch.end < IDLE_MS;

function frame(times: number[], now: number, key: "video" | "page"): void {
  const previous = times[times.length - 1];
  times.push(now);
  while (times.length > 0 && now - (times[0] ?? now) > 1000) times.shift();
  if (!pinching(now)) return;
  pinch[`${key}Frames`] += 1;
  pinch[`${key}Last`] = now;
  if (previous !== undefined && previous >= pinch.start) {
    pinch[`${key}GapMax`] = Math.max(pinch[`${key}GapMax`], now - previous);
  }
}

export const zoomStats = {
  /** setZoom was called with a new value (one per pointer move) */
  requested(): void {
    const now = performance.now();
    if (!pinching(now)) pinch = { ...emptyPinch(), start: now };
    pinch.end = now;
    pinch.requests += 1;
  },
  /** One applyConstraints call took `ms` */
  applied(ms: number): void {
    pinch.applies += 1;
    pinch.applyMsSum += ms;
    pinch.applyMsMax = Math.max(pinch.applyMsMax, ms);
  },
  /** Waiting for the new zoom to reach the screen took `ms` */
  handOff(ms: number): void {
    pinch.handOffs += 1;
    pinch.handOffMsSum += ms;
    pinch.handOffMsMax = Math.max(pinch.handOffMsMax, ms);
  },
  /** A camera frame reached the <video> (requestVideoFrameCallback) */
  videoFrame(now: number, presentedFrames: number): void {
    if (presentedCallbacks === 0) presentedFirst = presentedFrames;
    presentedLast = presentedFrames;
    presentedCallbacks += 1;
    frame(videoTimes, now, "video");
  },
  /** The page drew a frame (requestAnimationFrame) */
  pageFrame(now: number): void {
    frame(pageTimes, now, "page");
  },
  lines(): string[] {
    const p = pinch;
    const seconds = Math.max(0.001, (p.end - p.start) / 1000);
    const per = (n: number) => (n / seconds).toFixed(0);
    // Frames are counted until the pinch is known to be over, a little after the last move
    const fps = (n: number, last: number) =>
      (n / Math.max(0.001, (last - p.start) / 1000)).toFixed(0);
    const avg = (sum: number, n: number) => (n > 0 ? (sum / n).toFixed(0) : "-");
    const lines = [
      `now: video ${videoTimes.length} fps  page ${pageTimes.length} fps  ` +
        `frames shown/seen ${presentedLast - presentedFirst + 1}/${presentedCallbacks}`,
    ];
    if (p.requests === 0) return [...lines, "pinch: (pinch to measure)"];
    return [
      ...lines,
      `${pinching(performance.now()) ? "pinch" : "last pinch"}: ${seconds.toFixed(1)}s  ` +
        `moves ${per(p.requests)}/s  applies ${per(p.applies)}/s`,
      `  apply ms avg ${avg(p.applyMsSum, p.applies)} max ${p.applyMsMax.toFixed(0)}  ` +
        `hand-off ms avg ${avg(p.handOffMsSum, p.handOffs)} max ${p.handOffMsMax.toFixed(0)}`,
      `  video ${fps(p.videoFrames, p.videoLast)} fps, worst gap ${p.videoGapMax.toFixed(0)}ms  ` +
        `page ${fps(p.pageFrames, p.pageLast)} fps, worst gap ${p.pageGapMax.toFixed(0)}ms`,
    ];
  },
};
