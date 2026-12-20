import { useLayoutEffect, useRef, type Ref, type RefObject } from "react";
import type { PhotoRecord } from "../library";
import { BlobImage } from "./BlobImage";

// The pile of the latest shots in the corner of the viewfinder: it tells that a shot was saved,
// and opens the page to choose one.
export function ShotStack({
  ref,
  shots,
  count,
  landingId,
  onOpen,
}: {
  ref?: Ref<HTMLButtonElement>;
  /** Newest first */
  shots: PhotoRecord[];
  count: number;
  /** A shot still flying in: its card appears when it lands */
  landingId: string | null;
  onOpen: () => void;
}) {
  const shown = landingId ? count - 1 : count;
  return (
    <button
      ref={ref}
      type="button"
      className="stack"
      onClick={onOpen}
      aria-label={`撮った写真 ${shown}枚。タップして選ぶ`}
    >
      {[...shots].reverse().map((shot) => {
        const depth = shots.indexOf(shot);
        return (
          <span
            key={shot.id}
            className={`stack__card stack__card--${depth}`}
            style={shot.id === landingId ? { visibility: "hidden" } : undefined}
          >
            <BlobImage blob={shot.thumb} alt="" />
          </span>
        );
      })}
      {shown > 0 && (
        // Remounted on every change, so the count pops
        <span key={shown} className="stack__count" aria-hidden="true">
          {shown}
        </span>
      )}
    </button>
  );
}

// A new shot shrinking from the viewfinder onto the stack
const FLY_MS = 420;
const FLY_EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

export function FlyingCard({
  blob,
  from,
  target,
  onDone,
}: {
  blob: Blob;
  from: DOMRect;
  target: RefObject<HTMLElement | null>;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useLayoutEffect(() => {
    const el = ref.current;
    const to = target.current?.querySelector(".stack__card--0") ?? target.current;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      doneRef.current();
    };
    if (!el || !to || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    const end = to.getBoundingClientRect();
    Object.assign(el.style, {
      left: `${end.left}px`,
      top: `${end.top}px`,
      width: `${end.width}px`,
      height: `${end.height}px`,
    });
    const animation = el.animate(
      [
        {
          transform: `translate(${from.left - end.left}px, ${from.top - end.top}px) scale(${
            from.width / end.width
          }, ${from.height / end.height})`,
        },
        { transform: "none" },
      ],
      { duration: FLY_MS, easing: FLY_EASE },
    );
    // Cancelled only when this card goes away, and then nothing waits for it
    animation.finished.then(finish, () => {});
    return () => animation.cancel();
  }, [from, target]);

  return (
    <div ref={ref} className="flying-card" aria-hidden="true">
      <BlobImage blob={blob} alt="" />
    </div>
  );
}
