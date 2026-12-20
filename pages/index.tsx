import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { captureCanvas, formatZoom, formatZoomPrecise, zoomStops } from "../src/camera";
import { photoFromCanvas, photoFromFile } from "../src/images";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  OPACITY_STEPS,
  saveSettings,
  snapOpacity,
} from "../src/settings";
import { useCamera, type Camera } from "../src/useCamera";
import { useCurrentSession } from "../src/useCurrentSession";
import { usePinchZoom } from "../src/usePinchZoom";
import { usePreventPageZoom } from "../src/usePreventPageZoom";
import { usePreviewStats } from "../src/usePreviewStats";
import { BlobImage } from "../src/ui/BlobImage";
import { MoreIcon, TimelineIcon, UploadIcon } from "../src/ui/icons";
import { DetailView } from "../src/ui/DetailView";
import { SelectView } from "../src/ui/SelectView";
import { FlyingCard, ShotStack } from "../src/ui/ShotStack";
import { TimelineView } from "../src/ui/TimelineView";
import "../src/app.css";
import "../src/microinteractions/worm-dots.css";
import "../src/microinteractions/hold-confirm.css";

// How long the large zoom read-out stays after the last change
const READOUT_MS = 1200;
// The shutter waits at most this long for the camera to finish zooming (an iPhone pauses about
// 0.2 s per zoom change, plus the frames until the new zoom is on screen). If it is not done by
// then, the photo is cropped from what the camera has, which still matches the viewfinder.
const SETTLE_MS = 1000;
const TOAST_MS = 2400;

// お手本: the shutter takes the reference photo. 本番: it takes shots against the reference.
type Mode = "reference" | "shot";

// Screens over the camera; the browser's back button (and swipe back) closes them
type View =
  | { kind: "timeline" }
  | { kind: "select"; sessionId: string }
  | { kind: "detail"; sessionId: string };

export default function CameraPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDialogElement>(null);
  // Set from the URL, for checks on a real phone: ?debug shows what the camera reports, ?noclip
  // drops the viewfinder's clipping. Both stay on the page; nothing is sent anywhere.
  const [flags, setFlags] = useState({ debug: false, noclip: false });

  const views = useViewStack();
  const onCamera = views.stack.length === 0;
  const camera = useCamera(videoRef, onCamera);
  const library = useCurrentSession();

  const [mode, setMode] = useState<Mode>("reference");
  const [overlay, setOverlay] = useState({
    visible: DEFAULT_SETTINGS.overlayVisible,
    opacity: DEFAULT_SETTINGS.overlayOpacity,
  });
  const [grid, setGrid] = useState(DEFAULT_SETTINGS.gridVisible);
  const [capturing, setCapturing] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [flying, setFlying] = useState<{ id: string; blob: Blob; from: DOMRect } | null>(null);

  useEffect(() => {
    const query = new URLSearchParams(location.search);
    setFlags({ debug: query.has("debug"), noclip: query.has("noclip") });
    const saved = loadSettings();
    setOverlay({ visible: saved.overlayVisible, opacity: saved.overlayOpacity });
    setGrid(saved.gridVisible);
  }, []);

  // Once the library is read: with an お手本 the shutter takes 本番 shots, without one the お手本
  const libraryLoaded = library.loaded;
  const hasReference = library.reference !== null;
  useEffect(() => {
    if (libraryLoaded) setMode(hasReference ? "shot" : "reference");
  }, [libraryLoaded, hasReference]);

  const showToast = useCallback((text: string) => setToast({ text, key: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const ready = camera.status.kind === "ready";

  usePreventPageZoom();
  usePinchZoom(frameRef, camera.getZoom, camera.setZoom, ready && onCamera, camera.commitZoom);

  // Show the large read-out whenever the zoom changes, and hide it shortly after
  const [readout, setReadout] = useState(false);
  const lastZoom = useRef(camera.zoom);
  useEffect(() => {
    if (lastZoom.current === camera.zoom) return;
    lastZoom.current = camera.zoom;
    setReadout(true);
    const timer = setTimeout(() => setReadout(false), READOUT_MS);
    return () => clearTimeout(timer);
  }, [camera.zoom]);

  async function takePhoto() {
    const video = videoRef.current;
    const frame = frameRef.current;
    if (!video || !frame || !ready || capturing) return;
    setCapturing(true);
    try {
      // Let the camera finish a zoom in progress, so the photo matches the viewfinder
      camera.commitZoom();
      await Promise.race([
        camera.zoomSettled(),
        new Promise((resolve) => setTimeout(resolve, SETTLE_MS)),
      ]);
      setFlashKey((n) => n + 1);
      const scale = camera.captureScale();
      const canvas = captureCanvas(
        video,
        frame.clientWidth / frame.clientHeight,
        camera.mirrored,
        scale,
      );
      const photo = await photoFromCanvas(canvas);
      if (mode === "reference") {
        await library.setReference(photo);
        setMode("shot");
        showToast("お手本にしました");
      } else {
        const from = frame.getBoundingClientRect();
        const shot = await library.addShot(photo);
        setFlying({ id: shot.id, blob: shot.thumb, from });
      }
    } catch {
      showToast("撮影できませんでした。もう一度お試しください。");
    } finally {
      setCapturing(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    try {
      await library.setReference(await photoFromFile(file));
      setMode("shot");
      showToast("お手本にしました");
    } catch {
      showToast("この画像は読み込めませんでした");
    }
  }

  function changeOverlay(next: Partial<typeof overlay>) {
    const merged = { ...overlay, ...next };
    setOverlay(merged);
    saveSettings({ overlayVisible: merged.visible, overlayOpacity: merged.opacity });
  }

  function changeGrid(visible: boolean) {
    setGrid(visible);
    saveSettings({ gridVisible: visible });
  }

  const showOverlay = mode === "shot" && library.reference !== null && overlay.visible;
  const scale = camera.viewScale;
  // A screen covers the camera: keep Tab and screen readers out of what is underneath
  const covered = views.stack.length > 0;

  return (
    <div className="app">
      <header className="topbar" inert={covered}>
        <button
          type="button"
          className="icon-button"
          onClick={() => menuRef.current?.showModal()}
          aria-label="メニュー"
        >
          <MoreIcon />
        </button>
        <h1 className="visually-hidden">pmconf2026 Camera</h1>
      </header>

      <div className="stage" inert={covered}>
        <div className={flags.noclip ? "frame frame--noclip" : "frame"} ref={frameRef}>
          <video
            ref={videoRef}
            className="viewfinder"
            // Follows the requested zoom at once: enlarges what the camera has not zoomed yet
            // (or cannot zoom at all). The photo is cropped the same way in captureCanvas.
            style={{ transform: `scale(${camera.mirrored ? -scale : scale}, ${scale})` }}
            playsInline
            muted
            autoPlay
            aria-label="カメラのプレビュー"
          />
          {showOverlay && library.reference && (
            <BlobImage
              className="reference-overlay"
              blob={library.reference.blob}
              alt=""
              style={{ opacity: overlay.opacity }}
            />
          )}
          {grid && <div className="grid-lines" aria-hidden="true" />}

          {camera.status.kind === "starting" && onCamera && (
            <p className="overlay-message">カメラを起動しています…</p>
          )}
          {camera.status.kind === "error" && (
            <div className="overlay-message" role="alert">
              <p>{camera.status.message}</p>
              <button type="button" className="pill pill--light" onClick={camera.retry}>
                もう一度試す
              </button>
            </div>
          )}

          <button
            type="button"
            className={mode === "shot" ? "mode-pill mode-pill--shot" : "mode-pill"}
            onClick={() => setMode(mode === "reference" ? "shot" : "reference")}
            aria-label={
              mode === "reference"
                ? "いまはお手本を撮ります。タップで本番に切り替え"
                : "いまは本番を撮ります。タップでお手本に切り替え"
            }
          >
            {mode === "reference" ? "お手本" : "本番"}
          </button>

          {camera.lens && (
            <button
              type="button"
              className="lens-button"
              onClick={camera.nextLens}
              aria-label={`レンズを切り替える(今は ${camera.lens.count} 個中 ${camera.lens.index + 1} 番目)`}
            >
              レンズ {camera.lens.index + 1}/{camera.lens.count}
            </button>
          )}

          {ready && (
            <>
              <p
                className={readout ? "zoom-readout is-visible" : "zoom-readout"}
                aria-hidden="true"
              >
                {formatZoomPrecise(camera.zoom)}×
              </p>
              <ZoomBar camera={camera} />
            </>
          )}

          {mode === "shot" && library.recent.length > 0 && library.session && (
            <ShotStack
              ref={stackRef}
              shots={library.recent}
              count={library.session.shotIds.length}
              landingId={flying?.id ?? null}
              onOpen={() =>
                library.session && views.push({ kind: "select", sessionId: library.session.id })
              }
            />
          )}

          {toast && (
            <p key={toast.key} className="toast" role="status">
              {toast.text}
            </p>
          )}
          {flags.debug && <DebugPanel camera={camera} videoRef={videoRef} />}
          {flashKey > 0 && <div key={flashKey} className="flash" aria-hidden="true" />}
        </div>
      </div>

      <div className="dock" inert={covered}>
        <div className="overlay-controls">
          {mode === "shot" && library.reference ? (
            <OverlayControls
              visible={overlay.visible}
              opacity={overlay.opacity}
              onVisible={(visible) => changeOverlay({ visible })}
              onOpacity={(opacity) => changeOverlay({ opacity })}
            />
          ) : (
            <p className="hint">
              {mode === "reference"
                ? "お手本にする写真を撮るか、左下からアップロードしてください"
                : "お手本なしで撮っています"}
            </p>
          )}
        </div>

        <footer className="controls">
          <button
            type="button"
            className="icon-button icon-button--large"
            onClick={() => fileRef.current?.click()}
            aria-label="お手本の写真をアップロード"
          >
            <UploadIcon />
          </button>
          <button
            type="button"
            className="shutter"
            onClick={takePhoto}
            disabled={!ready || capturing || !library.loaded}
            aria-label={mode === "reference" ? "お手本を撮影する" : "撮影する"}
          />
          <button
            type="button"
            className="icon-button icon-button--large"
            onClick={() => views.push({ kind: "timeline" })}
            aria-label="タイムライン"
          >
            <TimelineIcon />
          </button>
        </footer>
      </div>

      <input
        ref={fileRef}
        className="visually-hidden"
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          void onFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {flying && (
        <FlyingCard
          blob={flying.blob}
          from={flying.from}
          target={stackRef}
          onDone={() => setFlying(null)}
        />
      )}

      <dialog
        ref={menuRef}
        className="sheet"
        aria-label="メニュー"
        onClick={(event) => {
          // A tap on the backdrop closes it
          if (event.target === event.currentTarget) menuRef.current?.close();
        }}
      >
        <div className="sheet__body">
          {/* A switch: it flips in place and the menu stays open, so the change shows above it */}
          <button
            type="button"
            role="switch"
            aria-checked={grid}
            className="sheet__item sheet__switch"
            onClick={() => changeGrid(!grid)}
          >
            <span>グリッド</span>
            <span className={grid ? "toggle is-on" : "toggle"} aria-hidden="true">
              <span className="toggle__pill">{grid ? "ON" : "OFF"}</span>
            </span>
          </button>
          {library.reference && (
            <>
              <button
                type="button"
                className="sheet__item"
                onClick={() => {
                  setMode("reference");
                  menuRef.current?.close();
                }}
              >
                お手本を撮り直す
              </button>
              <button
                type="button"
                className="sheet__item sheet__item--danger"
                onClick={() => {
                  void library.clearReference().then(() => setMode("reference"));
                  menuRef.current?.close();
                }}
              >
                お手本を外す
              </button>
            </>
          )}
          <p className="sheet__note">
            写真はこのブラウザの中にだけ保存され、サーバーには送られません。
          </p>
          <button type="button" className="sheet__item" onClick={() => menuRef.current?.close()}>
            閉じる
          </button>
        </div>
      </dialog>

      {/* Every screen in the stack stays drawn, so the one underneath shows while the next slides
          in (not the camera), and coming back finds it as it was. Only the top one takes input. */}
      {views.stack.map((view, i) => {
        const active = i === views.stack.length - 1;
        return (
          <div key={`${i}:${view.kind}`} className="screen-slot" inert={!active}>
            {renderScreen(view, active, views.stack[i - 1])}
          </div>
        );
      })}
    </div>
  );

  function renderScreen(view: View, active: boolean, below: View | undefined) {
    switch (view.kind) {
      case "timeline":
        return (
          <TimelineView
            active={active}
            onBack={() => views.back()}
            onOpen={(sessionId) => views.push({ kind: "detail", sessionId })}
          />
        );
      case "select":
        return (
          <SelectView
            key={view.sessionId}
            active={active}
            sessionId={view.sessionId}
            onBack={() => views.back()}
            onChosen={() => {
              // Chosen again from a record's detail: back to it. From the camera's stack: the
              // record's detail takes the select page's place, so back from it is the camera.
              if (below?.kind === "detail" && below.sessionId === view.sessionId) views.back();
              else views.replace({ kind: "detail", sessionId: view.sessionId });
            }}
          />
        );
      case "detail":
        return (
          <DetailView
            key={view.sessionId}
            active={active}
            sessionId={view.sessionId}
            onBack={() => views.back()}
            onReselect={(sessionId) => views.push({ kind: "select", sessionId })}
            onReuse={(sessionId) => {
              void library.reuseReference(sessionId).then((ok) => {
                if (!ok) return;
                setMode("shot");
                views.back(views.stack.length);
                showToast("このお手本で撮ります");
              });
            }}
            onDeleted={(sessionId) => {
              if (sessionId === library.session?.id) void library.reload();
              views.back();
            }}
          />
        );
    }
  }
}

// Screens pushed over the camera, kept in step with the browser history so back closes them
function useViewStack() {
  const [stack, setStack] = useState<View[]>([]);
  const depth = useRef(0);

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { pmView?: number } | null;
      const to = typeof state?.pmView === "number" ? state.pmView : 0;
      depth.current = Math.min(depth.current, to);
      setStack((s) => s.slice(0, to));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const push = useCallback((view: View) => {
    depth.current += 1;
    // Keep the router's own state (its scroll key): popping back to an entry it has rendered is
    // then a same-page step for it, not a reason to fetch the page data again
    history.pushState({ ...history.state, pmView: depth.current }, "");
    setStack((s) => [...s, view]);
  }, []);

  const back = useCallback((count = 1) => {
    if (count > 0) history.go(-count);
  }, []);

  // The top screen becomes another, with no new history entry: back skips the one it replaced
  const replace = useCallback((view: View) => {
    history.replaceState({ ...history.state, pmView: depth.current }, "");
    setStack((s) => [...s.slice(0, -1), view]);
  }, []);

  return { stack, push, back, replace };
}

// The お手本 overlay: on/off and how strongly it shows. The slider takes its behaviour from the
// Edge-aware tooltip study (https://microinteractions.dev/edge-aware-tooltip/): native range input,
// no transitions, 44px touch height, aria-valuetext with the unit. The value is shown beside the
// slider instead of in a floating label, which would cover the bottom of the viewfinder.
function OverlayControls({
  visible,
  opacity,
  onVisible,
  onOpacity,
}: {
  visible: boolean;
  opacity: number;
  onVisible: (visible: boolean) => void;
  onOpacity: (opacity: number) => void;
}) {
  const percent = Math.round(opacity * 100);
  const steps = OPACITY_STEPS.map((step) => Math.round(step * 100));
  return (
    // OFF hides the value and the slider but keeps their room, so nothing in the row moves
    <div className={visible ? "overlay-row" : "overlay-row is-off"}>
      <span className="opacity-value" aria-hidden="true">
        <span>{percent}%</span>
        <span className="opacity-value__widest">100%</span>
      </span>
      <div className="opacity-slider">
        <span className="opacity-slider__track" aria-hidden="true">
          {steps.map((step) => (
            <span key={step} className="opacity-slider__tick" />
          ))}
        </span>
        <input
          type="range"
          min={steps[0]}
          max={steps.at(-1)}
          step={steps[1]! - steps[0]!}
          value={percent}
          disabled={!visible}
          aria-label="お手本の濃さ"
          aria-valuetext={`${percent}パーセント`}
          onChange={(event) => onOpacity(snapOpacity(Number(event.target.value) / 100))}
        />
      </div>
      <button
        type="button"
        className={visible ? "toggle is-on" : "toggle"}
        onClick={() => onVisible(!visible)}
        aria-pressed={visible}
        aria-label="お手本を重ねる"
      >
        <span className="toggle__pill">{visible ? "ON" : "OFF"}</span>
      </button>
    </div>
  );
}

// Preset buttons (0.5 / 0.9 / 1.0) over the viewfinder. The button for the current range shows
// the live value, e.g. "0.7×" or "2.4×".
function ZoomBar({ camera }: { camera: Camera }) {
  const stops = zoomStops(camera.zoomRange);
  let active = 0;
  stops.forEach((stop, i) => {
    if (camera.zoom >= stop - 0.005) active = i;
  });

  return (
    <div className="zoom-bar" role="group" aria-label="ズームのプリセット">
      {stops.map((stop, i) => (
        <button
          key={stop}
          type="button"
          className={i === active ? "zoom-stop is-active" : "zoom-stop"}
          onClick={() => camera.setZoom(stop, "now")}
          aria-label={`${formatZoom(stop)}倍`}
          aria-pressed={i === active}
        >
          {i === active ? `${formatZoomPrecise(camera.zoom)}×` : formatZoom(stop)}
        </button>
      ))}
    </div>
  );
}

// Shown with ?debug in the URL, to see on a real phone what the browser reports
function DebugPanel({
  camera,
  videoRef,
}: {
  camera: Camera;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  const d = camera.debug;
  const stats = usePreviewStats(videoRef);
  return (
    <pre className="debug-panel">
      {[
        `camera: ${d.label}`,
        `mode: ${d.mode}  caps.zoom: ${d.capabilities}`,
        `range: ${camera.zoomRange.min}–${camera.zoomRange.max}`,
        `requested: ${camera.zoom.toFixed(3)}  camera: ${d.applied.toFixed(3)}`,
        `view scale: ${camera.viewScale.toFixed(3)}`,
        `lens: ${camera.lens ? `${camera.lens.index + 1}/${camera.lens.count}` : "-"}`,
        `error: ${d.lastError ?? "-"}`,
        ...stats,
      ].join("\n")}
    </pre>
  );
}
