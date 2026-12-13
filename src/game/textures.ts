import { tracePath } from '../generator/geometry';
import type { PieceDef, PuzzleDef } from '../generator/puzzle';

/** Texture pixel budget for all pieces (~80 MB of video memory). */
const TEXTURE_PIXEL_BUDGET = 20_000_000;
/** Largest useful on-screen piece size, in texture pixels. */
const MAX_PIECE_TEXTURE = 512;

export interface PieceImage {
  canvas: HTMLCanvasElement;
  /** Margin (in image pixels) around the piece's box, for the shadow. */
  pad: number;
  /** Texture pixels per image pixel. */
  scale: number;
}

export function pieceTextureScale(def: PuzzleDef): { scale: number; pad: number } {
  const pad = 0.06 * Math.min(def.pieceWidth, def.pieceHeight);
  let area = 0;
  for (const p of def.pieces) area += (p.bounds.w + 2 * pad) * (p.bounds.h + 2 * pad);
  const scale = Math.min(
    1,
    Math.sqrt(TEXTURE_PIXEL_BUDGET / area),
    MAX_PIECE_TEXTURE / Math.max(def.pieceWidth, def.pieceHeight),
  );
  return { scale, pad };
}

/** Draws a piece: clipped image, bevel, thin outline and drop shadow. */
export function renderPiece(
  piece: PieceDef,
  def: PuzzleDef,
  image: CanvasImageSource,
  scale: number,
  pad: number,
): PieceImage {
  const { bounds, outline } = piece;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil((bounds.w + 2 * pad) * scale));
  canvas.height = Math.max(1, Math.ceil((bounds.h + 2 * pad) * scale));
  const ctx = canvas.getContext('2d')!;
  const ox = pad - bounds.x;
  const oy = pad - bounds.y;
  const size = Math.min(def.pieceWidth, def.pieceHeight);
  ctx.scale(scale, scale);

  const path = new Path2D();
  tracePath(path, outline, ox, oy);

  // Drop shadow (shadow blur is expressed in canvas pixels).
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = pad * scale * 0.7;
  ctx.shadowOffsetX = pad * scale * 0.25;
  ctx.shadowOffsetY = pad * scale * 0.35;
  ctx.fillStyle = '#222';
  ctx.fill(path);
  ctx.restore();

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

  return { canvas, pad, scale };
}
