import { useEffect, useState } from "react";
import { listSessions, type Session } from "../library";
import { PairCard, shortDate, usePair } from "./PairCard";
import { ScreenHeader } from "./ScreenHeader";

// Every record kept in this browser, newest first: under each date ("12/24"), one card per record
// with the お手本 beside the shot. A card opens the record's detail screen.
export function TimelineView({
  active,
  onBack,
  onOpen,
}: {
  // false while another screen is on top; read the records again when it comes back
  active: boolean;
  onBack: () => void;
  onOpen: (sessionId: string) => void;
}) {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    listSessions()
      .then((all) => {
        if (!cancelled) setSessions(all.filter((s) => s.shotIds.length > 0 || s.referenceId));
      })
      .catch((error) => {
        console.error("Could not read the timeline", error);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  return (
    <section className="screen" aria-label="タイムライン">
      <ScreenHeader title="タイムライン" titleHidden onBack={onBack} />
      {/* Scrolled, the cards fade out under the header (as in the mockup) */}
      <div
        className={scrolled ? "timeline is-scrolled" : "timeline"}
        onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 2)}
      >
        {failed && <p className="screen__empty">記録を読み込めませんでした</p>}
        {sessions && sessions.length === 0 && <p className="screen__empty">まだ写真がありません</p>}
        {groupByDay(sessions ?? []).map(([day, items]) => (
          <section key={day} className="timeline__day" aria-label={day}>
            <h3 className="timeline__date">{day}</h3>
            {items.map((session) => (
              <TimelineCard key={session.id} session={session} onOpen={onOpen} />
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}

function TimelineCard({ session, onOpen }: { session: Session; onOpen: (id: string) => void }) {
  const pair = usePair(session);
  const time = new Date(session.createdAt).toLocaleTimeString("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const count = session.shotIds.length;
  return (
    <button
      type="button"
      className="timeline__card"
      onClick={() => onOpen(session.id)}
      aria-label={`${time} の記録。${count > 0 ? `写真 ${count}枚` : "まだ撮っていません"}`}
    >
      <PairCard pair={pair} lazy />
    </button>
  );
}

function groupByDay(sessions: Session[]): [string, Session[]][] {
  const days = new Map<string, Session[]>();
  for (const session of sessions) {
    const day = shortDate(session.createdAt);
    days.set(day, [...(days.get(day) ?? []), session]);
  }
  return [...days];
}
