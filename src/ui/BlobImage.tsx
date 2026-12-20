import { useEffect, useState, type CSSProperties } from "react";

// An <img> for a photo kept in this browser. The object URL lives only as long as the element.
export function BlobImage({
  blob,
  alt,
  className,
  style,
  lazy = false,
}: {
  blob: Blob | null | undefined;
  alt: string;
  className?: string;
  style?: CSSProperties;
  /** Decode only when it nears the screen (long lists of full-size photos) */
  lazy?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);

  if (!url) return <span className={className} style={style} aria-hidden="true" />;
  return (
    <img
      className={className}
      style={style}
      src={url}
      alt={alt}
      draggable={false}
      loading={lazy ? "lazy" : undefined}
      decoding="async"
    />
  );
}
