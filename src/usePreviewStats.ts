import { useEffect, useState, type RefObject } from "react";
import { zoomStats } from "./zoomStats";

// For the ?debug panel only: counts camera frames and page frames, and returns a few lines of
// text (refreshed twice a second) about the frame rates and the current / last pinch.
export function usePreviewStats(videoRef: RefObject<HTMLVideoElement | null>): string[] {
  const [lines, setLines] = useState<string[]>([]);

  useEffect(() => {
    const video = videoRef.current;
    let stopped = false;
    let raf = 0;

    const onVideoFrame: VideoFrameRequestCallback = (now, metadata) => {
      if (stopped) return;
      zoomStats.videoFrame(now, metadata.presentedFrames);
      video?.requestVideoFrameCallback(onVideoFrame);
    };
    if (video && typeof video.requestVideoFrameCallback === "function") {
      video.requestVideoFrameCallback(onVideoFrame);
    }
    const onPageFrame = (now: number) => {
      zoomStats.pageFrame(now);
      raf = requestAnimationFrame(onPageFrame);
    };
    raf = requestAnimationFrame(onPageFrame);

    const timer = setInterval(() => {
      const track = (video?.srcObject as MediaStream | null)?.getVideoTracks()[0];
      const s = track?.getSettings();
      setLines([
        `stream: ${video?.videoWidth ?? 0}x${video?.videoHeight ?? 0}` +
          ` @${s?.frameRate?.toFixed(0) ?? "?"}fps (settings ${s?.width ?? "?"}x${s?.height ?? "?"})`,
        ...zoomStats.lines(),
      ]);
    }, 500);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      clearInterval(timer);
    };
  }, [videoRef]);

  return lines;
}
