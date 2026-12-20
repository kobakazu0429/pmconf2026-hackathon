import { BackIcon } from "./icons";

// Back arrow on the left, an optional title in the middle. A hidden title still names the screen.
export function ScreenHeader({
  title,
  titleHidden = false,
  onBack,
}: {
  title?: string;
  titleHidden?: boolean;
  onBack: () => void;
}) {
  return (
    <header className="screen__header">
      <button type="button" className="icon-button" onClick={onBack} aria-label="戻る">
        <BackIcon />
      </button>
      {title && (
        <h2 className={titleHidden ? "screen__title visually-hidden" : "screen__title"}>{title}</h2>
      )}
      <span />
    </header>
  );
}
