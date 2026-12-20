import { useEffect, useState } from "react";
import { getPhotos, type PhotoRecord, type Session } from "../library";
import { BlobImage } from "./BlobImage";

// The shot a record shows: the chosen one, else the newest
export function shownShotId(session: Session): string | null {
  return session.chosenId ?? session.shotIds.at(-1) ?? null;
}

export interface Pair {
  reference: PhotoRecord | null;
  shot: PhotoRecord | null;
}

// The お手本 and the shown shot of a record. Reads again only when either changes.
export function usePair(session: Session | null): Pair | null {
  const [pair, setPair] = useState<Pair | null>(null);
  const referenceId = session?.referenceId ?? null;
  const shotId = session ? shownShotId(session) : null;

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void getPhotos([referenceId, shotId].filter((id): id is string => id !== null)).then(
      (found) => {
        if (cancelled) return;
        setPair({
          reference: found.find((p) => p.kind === "reference") ?? null,
          shot: found.find((p) => p.kind === "shot") ?? null,
        });
      },
    );
    return () => {
      cancelled = true;
    };
    // The ids are what matter: a re-read record with the same photos keeps its images
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenceId, shotId, session === null]);

  return pair;
}

// "12/24", with the year when it is not this year: "2025/12/24"
export function shortDate(time: number): string {
  const d = new Date(time);
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}/${md}`;
}

// The お手本 on the left and the shot on the right, in a thin frame (the mockup's card)
export function PairCard({ pair, lazy = false }: { pair: Pair | null; lazy?: boolean }) {
  return (
    <span className="pair">
      <PairSlot
        photo={pair?.reference}
        alt="お手本"
        empty="お手本なし"
        loading={!pair}
        lazy={lazy}
      />
      <PairSlot
        photo={pair?.shot}
        alt="撮った写真"
        empty="まだ撮っていません"
        loading={!pair}
        lazy={lazy}
      />
    </span>
  );
}

function PairSlot({
  photo,
  alt,
  empty,
  loading,
  lazy,
}: {
  photo: PhotoRecord | null | undefined;
  alt: string;
  empty: string;
  loading: boolean;
  lazy: boolean;
}) {
  if (photo) return <BlobImage className="pair__photo" blob={photo.blob} alt={alt} lazy={lazy} />;
  return <span className="pair__photo pair__empty">{loading ? "" : empty}</span>;
}
