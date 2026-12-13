import { type Cubic, type Pt, type Rect, controlBounds, lineCubic, reverseEdge } from './geometry';
import { cutCells, densitySites, hexCount, hexRows, hexSites, relaxedSites } from './cells';
import { createRng, type Rng } from './rng';

/**
 * classic: jigsaw on a grid; tiles: squares; free: irregular shapes;
 * hex: honeycomb; adaptive: irregular shapes sized by the picture's detail.
 */
export type CutStyle = 'classic' | 'tiles' | 'free' | 'hex' | 'adaptive';

/** Detail of the picture on a coarse grid (digits 0 to 9), for the adaptive cut. */
export interface DensityGrid {
  cols: number;
  rows: number;
  values: string;
  /** Where the small pieces go: in the detailed parts or in the plain ones. */
  small: 'detail' | 'flat';
}

/**
 * How the puzzle is played. jigsaw: free pieces; mystery: the same without
 * the model; sliding: tiles slid into the empty square; swap: tiles swapped two by two.
 */
export type GameMode = 'jigsaw' | 'mystery' | 'sliding' | 'swap';

export interface PuzzleParams {
  /** Image size in pixels. */
  width: number;
  height: number;
  cols: number;
  rows: number;
  seed: number;
  style: CutStyle;
  /** Tab size, as a fraction of the piece (0.1 by default). */
  tabSize?: number;
  /** Shape randomness, as a fraction of the piece (0.04 by default). */
  jitter?: number;
  /** Game option, not used by the cutting: pieces start turned and must be rotated. */
  rotation?: boolean;
  /** Adaptive cut: where the picture has detail. */
  density?: DensityGrid;
  /** Game mode (jigsaw when missing). Sliding and swap always cut squares. */
  mode?: GameMode;
}

export interface PieceDef {
  id: number;
  row: number;
  col: number;
  /** Closed clockwise outline, in image coordinates. */
  outline: Cubic[];
  /** Bounding box in image coordinates: its position is the piece's final spot. */
  bounds: Rect;
  neighbors: number[];
  /** A point well inside the piece, in image coordinates (to grab it). */
  inside: Pt;
  /** On the border of the picture (set by every cut but the grid ones, which use row and col). */
  border?: boolean;
}

export interface PuzzleDef {
  params: PuzzleParams;
  pieceWidth: number;
  pieceHeight: number;
  pieces: PieceDef[];
  /** Every cut once, for cuts not on a grid (see cutLines). */
  cuts?: Cubic[][];
}

/** Picks columns and rows for ~n near-square pieces on an image with the given width/height ratio. */
export function gridFor(n: number, ratio: number): { cols: number; rows: number } {
  const cols = Math.max(2, Math.round(Math.sqrt(n * ratio)));
  const rows = Math.max(2, Math.round(n / cols));
  return { cols, rows };
}

/**
 * Generates the edges of one cut line (Draradech's method).
 * Each edge is three cubics, expressed in (l, w) coordinates: l along the
 * line, w across it. The tab points to either side at random, and the last
 * control point of an edge mirrors the first one of the next edge, so the
 * line stays smooth at the corners.
 */
export function genLine(
  count: number,
  segLen: number,
  cross: number,
  wPos: number,
  rng: Rng,
  t: number,
  j: number,
): Cubic[][] {
  const uni = (min: number, max: number) => min + rng() * (max - min);
  let flip = false;
  let a = 0,
    b = 0,
    c = 0,
    d = 0,
    e = uni(-j, j);
  const next = () => {
    const old = flip;
    flip = rng() > 0.5;
    a = flip === old ? -e : e;
    b = uni(-j, j);
    c = uni(-j, j);
    d = uni(-j, j);
    e = uni(-j, j);
  };
  next();

  const edges: Cubic[][] = [];
  for (let i = 0; i < count; i++) {
    const s = flip ? -1 : 1;
    const P = (lv: number, wv: number): Pt => ({ x: segLen * (i + lv), y: wPos + cross * wv * s });
    const p0 = P(0, 0);
    const p1 = P(0.2, a);
    const p2 = P(0.5 + b + d, -t + c);
    const p3 = P(0.5 - t + b, t + c);
    const p4 = P(0.5 - 2 * t + b - d, 3 * t + c);
    const p5 = P(0.5 + 2 * t + b - d, 3 * t + c);
    const p6 = P(0.5 + t + b, t + c);
    const p7 = P(0.5 + b + d, -t + c);
    const p8 = P(0.8, e);
    const p9 = P(1, 0);
    edges.push([
      [p0, p1, p2, p3],
      [p3, p4, p5, p6],
      [p6, p7, p8, p9],
    ]);
    next();
  }
  return edges;
}

const swapXY = (edge: Cubic[]): Cubic[] =>
  edge.map((cb) => cb.map((p) => ({ x: p.y, y: p.x })) as Cubic);

export function generatePuzzle(params: PuzzleParams): PuzzleDef {
  const { width, height, cols, rows, seed, style } = params;
  const t = params.tabSize ?? 0.1;
  const j = params.jitter ?? 0.04;
  const pw = width / cols;
  const ph = height / rows;
  const rng = createRng(seed);

  if (style === 'adaptive') {
    const flat: DensityGrid = { cols: 1, rows: 1, values: '0', small: 'detail' };
    const sites = densitySites(width, height, cols * rows, params.density ?? flat, rng);
    const { pieces, cuts } = cutCells(sites, width, height, Math.sqrt(pw * ph), {
      seed: seed ^ 0x5bd1e995,
      tabs: true,
      tabSize: params.tabSize,
      jitter: params.jitter,
      localSize: true,
    });
    return { params, pieceWidth: pw, pieceHeight: ph, pieces, cuts };
  }

  if (style === 'free' || style === 'hex') {
    const size = Math.sqrt(pw * ph);
    const sites = style === 'hex' ? hexSites(width, height, cols) : relaxedSites(width, height, cols, rows, rng);
    const { pieces, cuts } = cutCells(sites, width, height, style === 'hex' ? pw : size, {
      seed: seed ^ 0x5bd1e995,
      tabs: true,
      tabSize: params.tabSize,
      jitter: params.jitter,
    });
    return { params, pieceWidth: pw, pieceHeight: style === 'hex' ? height / hexRows(width, height, cols) : ph, pieces, cuts };
  }

  // h[r][c]: inner horizontal edge below row r-1, left to right.
  // v[c][r]: inner vertical edge left of column c, top to bottom.
  const h: Cubic[][][] = [];
  const v: Cubic[][][] = [];
  for (let r = 1; r < rows; r++) {
    h[r] =
      style === 'tiles'
        ? Array.from({ length: cols }, (_, c) => [lineCubic({ x: c * pw, y: r * ph }, { x: (c + 1) * pw, y: r * ph })])
        : genLine(cols, pw, ph, r * ph, rng, t, j);
  }
  for (let c = 1; c < cols; c++) {
    v[c] =
      style === 'tiles'
        ? Array.from({ length: rows }, (_, r) => [lineCubic({ x: c * pw, y: r * ph }, { x: c * pw, y: (r + 1) * ph })])
        : genLine(rows, ph, pw, c * pw, rng, t, j).map(swapXY);
  }

  const pieces: PieceDef[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * pw,
        x1 = (c + 1) * pw,
        y0 = r * ph,
        y1 = (r + 1) * ph;
      const top = r === 0 ? [lineCubic({ x: x0, y: y0 }, { x: x1, y: y0 })] : h[r][c];
      const right = c === cols - 1 ? [lineCubic({ x: x1, y: y0 }, { x: x1, y: y1 })] : v[c + 1][r];
      const bottom = r === rows - 1 ? [lineCubic({ x: x1, y: y1 }, { x: x0, y: y1 })] : reverseEdge(h[r + 1][c]);
      const left = c === 0 ? [lineCubic({ x: x0, y: y1 }, { x: x0, y: y0 })] : reverseEdge(v[c][r]);
      const outline = [...top, ...right, ...bottom, ...left];

      const id = r * cols + c;
      const neighbors: number[] = [];
      if (r > 0) neighbors.push(id - cols);
      if (c < cols - 1) neighbors.push(id + 1);
      if (r < rows - 1) neighbors.push(id + cols);
      if (c > 0) neighbors.push(id - 1);

      pieces.push({ id, row: r, col: c, outline, bounds: controlBounds(outline), neighbors, inside: { x: x0 + pw / 2, y: y0 + ph / 2 } });
    }
  }
  return { params, pieceWidth: pw, pieceHeight: ph, pieces };
}

/** Number of pieces the parameters give (a honeycomb has a few more than cols × rows). */
export function pieceTotal(p: Pick<PuzzleParams, 'width' | 'height' | 'cols' | 'rows' | 'style'>): number {
  return p.style === 'hex' ? hexCount(p.cols, hexRows(p.width, p.height, p.cols)) : p.cols * p.rows;
}

/** Whether a piece is on the border (for the "edges" filter). */
export function isEdgePiece(p: PieceDef, def: PuzzleDef): boolean {
  if (p.border !== undefined) return p.border;
  return p.row === 0 || p.col === 0 || p.row === def.params.rows - 1 || p.col === def.params.cols - 1;
}

/**
 * Every cut once: the top and left edge of each piece, plus the right and
 * bottom borders. Used to draw the die line of a puzzle.
 */
export function cutLines(def: PuzzleDef): Cubic[][] {
  if (def.cuts) return def.cuts;
  const { cols, rows } = def.params;
  const lines: Cubic[][] = [];
  for (const p of def.pieces) {
    const k = p.outline.length / 4;
    const edge = (side: number) => p.outline.slice(side * k, (side + 1) * k);
    lines.push(edge(0), edge(3));
    if (p.col === cols - 1) lines.push(edge(1));
    if (p.row === rows - 1) lines.push(edge(2));
  }
  return lines;
}
