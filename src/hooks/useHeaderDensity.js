import { useLayoutEffect, useState } from "react";

/** Header is wide enough for labeled nav and actions. */
export const ROOMY_HEADER_MIN_PX = 1180;
/** Header still fits labeled primary tabs; secondary actions go icon-only. */
export const COMPACT_HEADER_MIN_PX = 920;

export function densityFromWidth(width) {
  const w = Number(width) || 0;
  if (w >= ROOMY_HEADER_MIN_PX) return "roomy";
  if (w >= COMPACT_HEADER_MIN_PX) return "compact";
  return "tight";
}

/**
 * Track the header's real width (windowed desktop, PWA, split view)
 * so controls can shrink instead of overflowing a fixed 14×N toolbar.
 */
export function useHeaderDensity(ref) {
  const [density, setDensity] = useState(() => (
    typeof window === "undefined" ? "roomy" : densityFromWidth(window.innerWidth)
  ));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const apply = () => setDensity(densityFromWidth(el.clientWidth));
    apply();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", apply);
      return () => window.removeEventListener("resize", apply);
    }

    const observer = new ResizeObserver(apply);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return density;
}
