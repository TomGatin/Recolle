/**
 * The three screen formats the app is designed for. Recolle mostly runs on a
 * tablet in landscape, and must stay comfortable on a phone.
 */
export type Layout = 'tablet-landscape' | 'tablet-portrait' | 'phone';

/** Shortest screen side from which we treat the device as a tablet. */
export const TABLET_MIN_SIDE = 600;

export function layoutFor(width: number, height: number): Layout {
  if (Math.min(width, height) < TABLET_MIN_SIDE) return 'phone';
  return width > height ? 'tablet-landscape' : 'tablet-portrait';
}

let current: Layout | undefined;
const listeners = new Set<(l: Layout) => void>();

export const currentLayout = (): Layout => current ?? layoutFor(innerWidth, innerHeight);

/**
 * Keeps `data-layout` on <html> up to date (the CSS reads it) and tells
 * listeners when the format changes, e.g. when the tablet is turned.
 */
export function watchLayout(): void {
  const update = () => {
    const next = layoutFor(innerWidth, innerHeight);
    if (next === current) return;
    current = next;
    document.documentElement.dataset.layout = next;
    listeners.forEach((f) => f(next));
  };
  addEventListener('resize', update);
  update();
}

export function onLayoutChange(f: (l: Layout) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
