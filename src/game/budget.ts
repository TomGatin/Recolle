/** What the game needs to know about the device to size its textures. */
export interface DeviceInfo {
  /** Screen size in CSS pixels. */
  width: number;
  height: number;
  devicePixelRatio: number;
  /** `navigator.deviceMemory` (GB), when the browser gives it. */
  memoryGb?: number;
}

export interface Budget {
  /** Texture pixels allowed for all the pieces together. */
  texturePixels: number;
  /** Largest useful size of one piece's texture, in pixels. */
  pieceMaxPx: number;
  /** Most pieces offered when creating a puzzle. */
  maxPieces: number;
  /** Side of one atlas page, in pixels. */
  pageSide: number;
}

const MB = 1_000_000;

/**
 * Sizes the textures from the screen: a tablet has more pixels to fill
 * than a phone, so it gets sharper pieces, and up to 2000 of them. Devices
 * that report little memory get less.
 */
export function deviceBudget(d: DeviceInfo): Budget {
  const dpr = Math.min(Math.max(d.devicePixelRatio || 1, 1), 3);
  const screenPx = d.width * d.height * dpr * dpr;
  const low = d.memoryGb !== undefined && d.memoryGb <= 2;
  const tablet = Math.min(d.width, d.height) >= 600;
  let texturePixels = Math.min(Math.max(screenPx * 6, 12 * MB), 32 * MB);
  // Phones have less memory for pictures: smaller pages, fewer pixels in all.
  if (low || !tablet) texturePixels = Math.min(texturePixels, 12 * MB);
  // Zoomed in to the full, a piece covers about 70 % of the short side.
  const pieceMaxPx = Math.round(Math.min(Math.max(0.7 * Math.min(d.width, d.height) * dpr, 256), 1024));
  let maxPieces = tablet ? 2000 : 1000;
  if (low) maxPieces /= 2;
  return { texturePixels, pieceMaxPx, maxPieces, pageSide: tablet && !low ? 4096 : 2048 };
}

export function currentBudget(): Budget {
  return deviceBudget({
    width: screen.width || innerWidth,
    height: screen.height || innerHeight,
    devicePixelRatio: devicePixelRatio,
    memoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  });
}

/** Screen pixels one pixel of the cut picture may cover at most. */
export const MAX_MAGNIFICATION = 3;

/**
 * Largest table zoom (CSS pixels per picture pixel) that keeps the picture
 * smooth. `textureScale` is the share of the picture's pixels kept in the
 * piece textures, `resolution` the screen pixels per CSS pixel.
 */
export function maxZoom(textureScale: number, resolution: number): number {
  return (MAX_MAGNIFICATION * textureScale) / resolution;
}
