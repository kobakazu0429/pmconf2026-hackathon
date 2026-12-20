import { useEffect, useRef } from "react";
import { loadMicrointeractions } from "../microinteractions/load";

// Hold to confirm, from microinteractions.dev, copied as its custom element:
// https://microinteractions.dev/hold-confirm/ . Hold 1.2 s to delete; a click from assistive
// technology opens the dialog instead. The markup and classes must stay as they are for the script.
export function HoldToDelete({ onConfirm }: { onConfirm: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const confirmRef = useRef(onConfirm);
  confirmRef.current = onConfirm;

  useEffect(() => {
    void loadMicrointeractions();
    const el = ref.current;
    if (!el) return;
    const handler = () => confirmRef.current();
    el.addEventListener("holdconfirm", handler);
    return () => el.removeEventListener("holdconfirm", handler);
  }, []);

  return (
    <hold-to-confirm ref={ref} className="hold-demo">
      <button className="hold-button" type="button" aria-label="この記録を削除" data-state="idle">
        <span className="hold-labels" aria-hidden="true">
          <span className="hold-idle">長押しで削除</span>
          <span className="hold-waiting">そのまま押して…</span>
          <span className="hold-sizer">削除しました</span>
        </span>
        <span className="hold-layer hold-layer-progress" data-hold-progress="" aria-hidden="true">
          <span className="hold-labels">
            <span className="hold-idle">長押しで削除</span>
            <span className="hold-waiting">そのまま押して…</span>
            <span className="hold-sizer">削除しました</span>
          </span>
        </span>
        <span className="hold-layer hold-layer-done" aria-hidden="true">
          <svg
            viewBox="0 0 20 20"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m4.5 10 3.5 3.5 7.5-7.5" />
          </svg>
          削除しました
        </span>
      </button>
      <span className="hold-hidden" data-hold-instructions="" />
      <span className="hold-hidden" role="status" />
      <dialog className="hold-dialog" aria-label="この記録を削除">
        <p>この記録を削除しますか? 写真も消えます。</p>
        <div className="hold-dialog-actions">
          <button type="button" value="cancel">
            キャンセル
          </button>
          <button type="button" value="confirm">
            削除
          </button>
        </div>
      </dialog>
    </hold-to-confirm>
  );
}
