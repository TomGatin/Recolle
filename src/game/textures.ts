import { tracePath } from '../generator/geometry';
import type { PieceDef, PuzzleDef } from '../generator/puzzle';
import { packShelves, type AtlasLayout, type Size } from './atlas';
import type { Budget } from './budget';

/** Largest side of an atlas page: every GPU the app targets handles 4096. */
export const ATLAS_PAGE = 4096;

/** A 2D context from a page canvas or from an OffscreenCanvas in a worker. */
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface PieceAtlas {
  /** Texture pixels per image pixel. */
  scale: number;
  /** Margin (in image pixels) around each piece's box, for the bevel. */
  pad: number;
  /** Texture size of each piece, in pixels. */
  sizes: Size[];
  layout: AtlasLayout;
}

/** Chooses the texture scale from the device's budget and packs the pieces in pages. */
export function planAtlas(def: PuzzleDef, budget: Pick<Budget, 'texturePixels' | 'pieceMaxPx'> & { pageSide?: number }): PieceAtlas {
  const pad = 0.03 * Math.min(def.pieceWidth, def.pieceHeight);
  let area = 0;
  for (const p of def.pieces) area += (p.bounds.w + 2 * pad) * (p.bounds.h + 2 * pad);
  const scale = Math.min(
    1,
    Math.sqrt(budget.texturePixels / area),
    budget.pieceMaxPx / Math.max(def.pieceWidth, def.pieceHeight),
  );
  const sizes = def.pieces.map((p) => ({
    w: Math.max(1, Math.ceil((p.bounds.w + 2 * pad) * scale)),
    h: Math.max(1, Math.ceil((p.bounds.h + 2 * pad) * scale)),
  }));
  return { scale, pad, sizes, layout: packShelves(sizes, Math.min(ATLAS_PAGE, budget.pageSide ?? ATLAS_PAGE)) };
}

/**
 * Draws every piece of one atlas page: clipped image, bevel and thin
 * outline. Shadows are not baked in: the game view draws them from the
 * same textures, so the theme can change them at any time. Runs in the
 * cutting worker, or on the page when workers cannot draw.
 */
export function drawAtlasPage(
  ctx: Ctx2D,
  page: number,
  def: PuzzleDef,
  image: CanvasImageSource,
  atlas: PieceAtlas,
  onPiece?: () => void,
) {
  const { placements } = atlas.layout;
  for (const p of def.pieces) {
    const at = placements[p.id];
    if (at.page !== page) continue;
    ctx.save();
    ctx.translate(at.x, at.y);
    // Keep each piece inside its own cell.
    ctx.beginPath();
    ctx.rect(0, 0, atlas.sizes[p.id].w, atlas.sizes[p.id].h);
    ctx.clip();
    drawPiece(ctx, p, def, image, atlas.scale, atlas.pad);
    ctx.restore();
    onPiece?.();
  }
}

function drawPiece(ctx: Ctx2D, piece: PieceDef, def: PuzzleDef, image: CanvasImageSource, scale: number, pad: number) {
  const { bounds, outline } = piece;
  const ox = pad - bounds.x;
  const oy = pad - bounds.y;
  const size = Math.min(def.pieceWidth, def.pieceHeight);
  ctx.scale(scale, scale);
  // When the picture is shrunk to fit the budget, average the pixels instead
  // of skipping some, which leaves jagged, grainy detail.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const path = new Path2D();
  tracePath(path, outline, ox, oy);

  // Clipped image: only the useful area of the source image is copied.
  ctx.save();
  ctx.clip(path);
  const sx = Math.max(0, bounds.x);
  const sy = Math.max(0, bounds.y);
  const sw = Math.min(def.params.width, bounds.x + bounds.w) - sx;
  const sh = Math.min(def.params.height, bounds.y + bounds.h) - sy;
  ctx.drawImage(image, sx, sy, sw, sh, sx + ox, sy + oy, sw, sh);

  // Bevel: a light rim on the top-left and a dark one on the bottom-right.
  const lw = size * 0.05;
  ctx.lineWidth = lw;
  ctx.translate(lw * 0.35, lw * 0.35);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.stroke(path);
  ctx.translate(-lw * 0.7, -lw * 0.7);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.stroke(path);
  ctx.restore();

  ctx.lineWidth = Math.max(1 / scale, size * 0.006);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.stroke(path);
}
