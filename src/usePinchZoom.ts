import { useEffect, type RefObject } from "react";

// Two-finger pinch (phones) and wheel / trackpad pinch (PCs) on `ref` change the zoom.
// The element needs `touch-action: none` so the browser does not zoom the page instead.
// `onEnd` runs when the fingers lift (wheels have no end; the camera handles that by itself).
export function usePinchZoom(
  ref: RefObject<HTMLElement | null>,
  getZoom: () => number,
  setZoom: (zoom: number) => void,
  enabled: boolean,
  onEnd?: () => void,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    const points = new Map<number, { x: number; y: number }>();
    let startDistance = 0;
    let startZoom = 1;

    const distance = () => {
      const [a, b] = [...points.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size === 2) {
        startDistance = distance();
        startZoom = getZoom();
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!points.has(e.pointerId)) return;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size === 2 && startDistance > 0) {
        setZoom((startZoom * distance()) / startDistance);
      }
    };
    const onUp = (e: PointerEvent) => {
      points.delete(e.pointerId);
      if (points.size < 2 && startDistance > 0) {
        startDistance = 0;
        onEnd?.();
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // A trackpad pinch arrives as a wheel event with ctrlKey and small deltas
      const speed = e.ctrlKey ? 0.01 : 0.002;
      setZoom(getZoom() * Math.exp(-e.deltaY * speed));
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
    };
  }, [ref, getZoom, setZoom, enabled, onEnd]);
}
