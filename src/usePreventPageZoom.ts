import { useEffect } from "react";

// Keeps the browser from zooming the page itself: a pinch should only ever zoom the camera.
// - iPhone Safari ignores user-scalable=no, but its pinch runs through the non-standard
//   gesture* events, and cancelling those stops the page zoom.
// - Two-finger touchstart / touchmove: a fallback for browsers without gesture events. Pointer
//   events still fire, so the camera pinch on the viewfinder keeps working.
// - Ctrl+wheel is how PC trackpads (and Ctrl+scroll) zoom the page.
// CSS `touch-action: none` on html/body also turns off double-tap zoom.
export function usePreventPageZoom(): void {
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    const onMultiTouch = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    const options = { passive: false } as const;
    const gestures = ["gesturestart", "gesturechange", "gestureend"];

    for (const type of gestures) document.addEventListener(type, prevent, options);
    document.addEventListener("touchstart", onMultiTouch, options);
    document.addEventListener("touchmove", onMultiTouch, options);
    document.addEventListener("wheel", onWheel, options);
    return () => {
      for (const type of gestures) document.removeEventListener(type, prevent);
      document.removeEventListener("touchstart", onMultiTouch);
      document.removeEventListener("touchmove", onMultiTouch);
      document.removeEventListener("wheel", onWheel);
    };
  }, []);
}
