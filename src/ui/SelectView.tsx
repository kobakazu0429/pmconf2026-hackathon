import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { getPhotos, getSession, setChosen, type PhotoRecord, type Session } from "../library";
import { loadMicrointeractions } from "../microinteractions/load";
import { BlobImage } from "./BlobImage";
import { ScreenHeader } from "./ScreenHeader";

// More dots than this do not fit beside the counter under a slide; past it only the counter shows
const MAX_DOTS = 7;
// Slides this close to the current one get the full photo; the others the thumbnail
const FULL_NEAR = 2;

type Loaded = { session: Session; shots: PhotoRecord[] } | "missing" | null;

// Swipe through the shots of a session and pick one with これを選ぶ
export function SelectView({
  active,
  sessionId,
  onBack,
  onChosen,
}: {
  // false while the save page is on top; the chosen shot may have changed when it comes back
  active: boolean;
  sessionId: string;
  onBack: () => void;
  onChosen: (shotId: string) => void;
}) {
  const [data, setData] = useState<Loaded>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  // The carousel's position right now; `index` follows it a frame later, through scroll events
  const readIndex = useRef<(() => number) | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const session = await getSession(sessionId);
      if (!session || session.shotIds.length === 0) {
        if (!cancelled) setData("missing");
        return;
      }
      const shots = await getPhotos(session.shotIds);
      if (cancelled) return;
      const chosen = session.chosenId ? shots.findIndex((s) => s.id === session.chosenId) : -1;
      // Start on the chosen shot, else on the newest
      setIndex(chosen >= 0 ? chosen : shots.length - 1);
      setData({ session, shots });
    })().catch((error) => {
      console.error("Could not read the shots", error);
      if (!cancelled) setData("missing");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  // Back from the save page: take the session again, so the chosen badge moves; the shots are the same
  const wasActive = useRef(active);
  useEffect(() => {
    const returning = active && !wasActive.current;
    wasActive.current = active;
    if (!returning) return;
    let cancelled = false;
    void getSession(sessionId).then((session) => {
      if (cancelled || !session) return;
      setData((d) => (d && d !== "missing" ? { ...d, session } : d));
    });
    return () => {
      cancelled = true;
    };
  }, [active, sessionId]);

  async function choose() {
    if (!data || data === "missing" || busy) return;
    const at = readIndex.current?.() ?? index;
    const shot = data.shots[at];
    if (!shot) return;
    setBusy(true);
    try {
      await setChosen(data.session.id, shot.id);
      onChosen(shot.id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="screen" aria-label="写真を選ぶ">
      <ScreenHeader onBack={onBack} />
      <div className="select">
        {data === "missing" && <p className="screen__empty">写真がありません</p>}
        {data && data !== "missing" && (
          <>
            {data.shots.length === 1 ? (
              <div className="select__single">
                <ShotSlide shot={data.shots[0]!} full chosen={data.session.chosenId} />
              </div>
            ) : (
              <ShotCarousel
                shots={data.shots}
                initial={index}
                chosenId={data.session.chosenId}
                onIndex={setIndex}
                readIndex={readIndex}
              />
            )}
            <button type="button" className="choose-button" onClick={choose} disabled={busy}>
              これを選ぶ
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function ShotSlide({
  shot,
  full,
  chosen,
}: {
  shot: PhotoRecord;
  full: boolean;
  chosen: string | null;
}) {
  return (
    <>
      <BlobImage className="slide__photo" blob={full ? shot.blob : shot.thumb} alt="撮った写真" />
      {chosen === shot.id && <span className="slide__badge">選んだ写真</span>}
    </>
  );
}

// The carousel is the Worm dots study from microinteractions.dev, copied as its custom element:
// https://microinteractions.dev/worm-dots/ . Its markup, data- attributes and classes must stay as
// they are, because the script (src/microinteractions/worm-dots.js) looks them up.
function ShotCarousel({
  shots,
  initial,
  chosenId,
  onIndex,
  readIndex,
}: {
  shots: PhotoRecord[];
  initial: number;
  chosenId: string | null;
  onIndex: (index: number) => void;
  readIndex: RefObject<(() => number) | null>;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(initial);
  const [ready, setReady] = useState(false);
  const count = shots.length;
  // React writes these once; afterwards the custom element owns them
  const [start] = useState(initial);

  const step = useCallback(() => {
    const slides = trackRef.current?.querySelectorAll<HTMLElement>("[data-slide]");
    return slides && slides.length > 1 ? slides[1]!.offsetLeft - slides[0]!.offsetLeft : 0;
  }, []);

  // Once the element is defined (and so set up), start on the chosen or newest shot
  useEffect(() => {
    let cancelled = false;
    void loadMicrointeractions()
      .then(() => customElements.whenDefined("worm-dots"))
      .then(() => {
        const track = trackRef.current;
        if (cancelled || !track) return;
        track.scrollLeft = start * step();
        // The element redraws its worm and counter on scroll; this one would otherwise come a frame late
        track.dispatchEvent(new Event("scroll"));
      })
      .catch((error) => console.error("Could not load the carousel dots", error))
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [start, step]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    // The slide nearest the scroll position, the same rule the dots use for aria-current
    const nearest = () => {
      const size = step();
      const index = size > 0 ? Math.round(track.scrollLeft / size) : 0;
      return Math.max(0, Math.min(count - 1, index));
    };
    const onScroll = () => {
      const index = nearest();
      setCurrent(index);
      onIndex(index);
    };
    readIndex.current = nearest;
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      readIndex.current = null;
      track.removeEventListener("scroll", onScroll);
    };
  }, [count, onIndex, readIndex, step]);

  const label = (i: number) => `${count}枚中 ${i + 1}枚目`;

  return (
    <worm-dots
      className={count > MAX_DOTS ? "wd select__carousel wd--many" : "wd select__carousel"}
      dir="ltr"
      role="region"
      aria-roledescription="carousel"
      aria-label="撮った写真"
      style={ready ? undefined : { visibility: "hidden" }}
    >
      <div className="wd-track" tabIndex={-1} data-track="" ref={trackRef}>
        {shots.map((shot, i) => (
          <div
            key={shot.id}
            className="wd-slide"
            role="group"
            dir="auto"
            aria-roledescription="slide"
            aria-label={label(i)}
            data-slide=""
          >
            <ShotSlide shot={shot} full={Math.abs(i - current) <= FULL_NEAR} chosen={chosenId} />
          </div>
        ))}
      </div>
      <div className="wd-pager">
        <div className="wd-strip" role="group" aria-label="写真を選ぶ" data-strip="">
          <span className="wd-ring" aria-hidden="true" data-ring="" />
          <span className="wd-worm" aria-hidden="true" data-worm="" />
          {shots.map((shot, i) => (
            <button
              key={shot.id}
              className="wd-dot"
              type="button"
              aria-label={label(i)}
              aria-current={i === start ? "true" : undefined}
              tabIndex={i === start ? undefined : -1}
              data-dot=""
            />
          ))}
        </div>
        <p className="wd-counter" aria-hidden="true" data-counter="">
          {start + 1} / {count}
        </p>
      </div>
      <p className="wd-vh" aria-live="polite" data-status="" />
    </worm-dots>
  );
}
