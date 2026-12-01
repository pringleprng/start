import { ReactNode, useEffect, useState } from "react";

/**
 * An <img> that walks down a list of candidate URLs until one loads, then fades in.
 * Shows `fallback` when none of them load.
 */
export function Art({
  urls,
  className,
  fallback,
  lazy,
}: {
  urls: string[];
  className?: string;
  fallback?: ReactNode;
  /** Load only when scrolled near the screen (for big grids). */
  lazy?: boolean;
}) {
  const key = urls.join("|");
  const [state, setState] = useState({ key, i: 0, loaded: false });

  useEffect(() => {
    setState((s) => (s.key === key ? s : { key, i: 0, loaded: false }));
  }, [key]);

  const { i, loaded } = state.key === key ? state : { i: 0, loaded: false };
  if (i >= urls.length) return <>{fallback ?? null}</>;

  return (
    <img
      key={urls[i]}
      className={`${className ?? ""} hs-img${loaded ? " hs-img-loaded" : ""}`}
      src={urls[i]}
      alt=""
      draggable={false}
      loading={lazy ? "lazy" : undefined}
      decoding="async"
      onLoad={(e) => {
        // A 1x1 "missing" placeholder counts as missing.
        const img = e.currentTarget;
        if (img.naturalWidth <= 1 && img.naturalHeight <= 1) setState({ key, i: i + 1, loaded: false });
        else setState({ key, i, loaded: true });
      }}
      onError={() => setState({ key, i: i + 1, loaded: false })}
    />
  );
}
