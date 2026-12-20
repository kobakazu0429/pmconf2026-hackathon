import { useEffect, useRef, useState } from "react";
import { photoFileName, savePhoto, savesViaShareSheet } from "../camera";
import { composeSideBySide } from "../images";
import { deleteSession, getSession, type Session } from "../library";
import { HoldToDelete } from "./HoldToDelete";
import { MoreBubbleIcon, ShareIcon } from "./icons";
import { PairCard, shortDate, usePair } from "./PairCard";
import { ScreenHeader } from "./ScreenHeader";

// After a hold confirms, the check shows this long before the screen goes
const LEAVE_AFTER_MS = 500;

interface Files {
  shot: File;
  /** お手本 and the shot side by side; null without an お手本 */
  compare: File | null;
}

// One record: its date, the お手本 beside the shown shot, and below them "…" (more) and share.
// Share saves the two side by side (or the shot alone, without an お手本). The files are made before
// a tap: the iPhone share sheet must open straight from it.
export function DetailView({
  active,
  sessionId,
  onBack,
  onReselect,
  onReuse,
  onDeleted,
}: {
  // false while the select page is on top; the shown shot may have changed when it comes back
  active: boolean;
  sessionId: string;
  onBack: () => void;
  onReselect: (sessionId: string) => void;
  onReuse: (sessionId: string) => void;
  onDeleted: (sessionId: string) => void;
}) {
  const [session, setSession] = useState<Session | null | "missing">(null);
  const pair = usePair(session && session !== "missing" ? session : null);
  const [files, setFiles] = useState<Files | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shareSheet, setShareSheet] = useState(false);
  const menuRef = useRef<HTMLDialogElement>(null);

  useEffect(() => setShareSheet(savesViaShareSheet()), []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    getSession(sessionId)
      .then((found) => {
        if (!cancelled) setSession(found ?? "missing");
      })
      .catch((error) => {
        console.error("Could not read this record", error);
        if (!cancelled) setSession("missing");
      });
    return () => {
      cancelled = true;
    };
  }, [active, sessionId]);

  // The files to save, made again only when the shown photos change
  useEffect(() => {
    setFiles(null);
    setNotice(null);
    if (!pair?.shot) return;
    const { reference, shot } = pair;
    let cancelled = false;
    void (async () => {
      const taken = new Date(shot.createdAt);
      const compare = reference ? await composeSideBySide(reference.blob, shot.blob) : null;
      if (cancelled) return;
      setFiles({
        shot: new File([shot.blob], photoFileName(taken), { type: "image/jpeg" }),
        compare: compare
          ? new File([compare], photoFileName(taken, "_compare"), { type: "image/jpeg" })
          : null,
      });
    })().catch((error) => {
      console.error("Could not make the side-by-side image", error);
    });
    return () => {
      cancelled = true;
    };
  }, [pair]);

  async function save(kind: "photo" | "compare") {
    const file = kind === "photo" ? files?.shot : (files?.compare ?? files?.shot);
    if (!file) return;
    const result = await savePhoto(file);
    if (result === "cancelled") return;
    setNotice(result === "downloaded" ? "ダウンロードしました" : "保存しました");
  }

  function fromMenu(action: () => void) {
    menuRef.current?.close();
    action();
  }

  if (session === "missing") {
    return (
      <section className="screen" aria-label="記録">
        <ScreenHeader onBack={onBack} />
        <p className="screen__empty">この記録は見つかりませんでした</p>
      </section>
    );
  }

  const hasBoth = Boolean(pair?.reference && pair.shot);
  return (
    <section className="screen" aria-label="記録">
      <ScreenHeader title={session ? shortDate(session.createdAt) : ""} onBack={onBack} />
      <div className="detail">
        <PairCard pair={pair} />
        <div className="detail__actions">
          <button
            type="button"
            className="icon-button"
            onClick={() => menuRef.current?.showModal()}
            aria-label="その他"
            disabled={!session}
          >
            <MoreBubbleIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => save("compare")}
            disabled={!files}
            aria-label={hasBoth ? "お手本と並べて保存" : "写真を保存"}
          >
            <ShareIcon />
          </button>
        </div>
        <p className="detail__notice" aria-live="polite">
          {notice ??
            (shareSheet && files ? "共有から「画像を保存」を選ぶと写真アプリに入ります" : "")}
        </p>
      </div>

      <dialog
        ref={menuRef}
        className="sheet"
        aria-label="その他"
        onClick={(event) => {
          if (event.target === event.currentTarget) menuRef.current?.close();
        }}
      >
        <div className="sheet__body">
          {hasBoth && (
            <button
              type="button"
              className="sheet__item"
              disabled={!files}
              onClick={() => fromMenu(() => void save("photo"))}
            >
              写真だけ保存
            </button>
          )}
          {session && session.shotIds.length > 1 && (
            <button
              type="button"
              className="sheet__item"
              onClick={() => fromMenu(() => onReselect(sessionId))}
            >
              写真を選び直す
            </button>
          )}
          {session?.referenceId && (
            <button
              type="button"
              className="sheet__item"
              onClick={() => fromMenu(() => onReuse(sessionId))}
            >
              このお手本で撮る
            </button>
          )}
          <div className="sheet__hold">
            <HoldToDelete
              onConfirm={() => {
                void deleteSession(sessionId)
                  .then(() => {
                    setTimeout(() => {
                      menuRef.current?.close();
                      onDeleted(sessionId);
                    }, LEAVE_AFTER_MS);
                  })
                  .catch((error) => {
                    console.error("Could not delete this record", error);
                  });
              }}
            />
          </div>
          <button type="button" className="sheet__item" onClick={() => menuRef.current?.close()}>
            閉じる
          </button>
        </div>
      </dialog>
    </section>
  );
}
