import { Delaunay } from 'd3-delaunay';
import { type Cubic, type Pt, controlBounds, lineCubic, polygonArea } from './geometry';
import { genLine, type PieceDef } from './puzzle';
import { createRng, type Rng } from './rng';

/**
 * Pieces cut along the cells of a Voronoi diagram: irregular shapes
 * ("Formes libres") from relaxed random points, or hexagons from a honeycomb
 * of points. Each edge shared by two cells gets a tab when it is long enough,
 * generated once and walked the other way by the neighbour.
 */
export interface CellCut {
  pieces: PieceDef[];
  /** Every cut once (inner edges and the border), to draw the die line. */
  cuts: Cubic[][];
}

/** Rows of a honeycomb of `cols` columns: hexagons about as tall as wide. */
export function hexRows(width: number, height: number, cols: number): number {
  return Math.max(2, Math.round(height / ((width / cols) * 0.866)));
}

/** Pieces of a honeycomb: odd rows have one more (half hexagons on both sides). */
export function hexCount(cols: number, rows: number): number {
  return cols * rows + Math.floor(rows / 2);
}

export function hexSites(width: number, height: number, cols: number): Pt[] {
  const rows = hexRows(width, height, cols);
  const dx = width / cols;
  const dy = height / rows;
  const sites: Pt[] = [];
  for (let r = 0; r < rows; r++) {
    const odd = r % 2 === 1;
    for (let c = 0; c < cols + (odd ? 1 : 0); c++) sites.push({ x: (c + (odd ? 0 : 0.5)) * dx, y: (r + 0.5) * dy });
  }
  return sites;
}

/** Jittered grid points spread evenly by a few rounds of Lloyd's algorithm. */
export function relaxedSites(width: number, height: number, cols: number, rows: number, rng: Rng, rounds = 3): Pt[] {
  const pw = width / cols;
  const ph = height / rows;
  let sites: Pt[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) sites.push({ x: (c + 0.15 + 0.7 * rng()) * pw, y: (r + 0.15 + 0.7 * rng()) * ph });
  }
  for (let i = 0; i < rounds; i++) {
    const vor = Delaunay.from(sites, (p) => p.x, (p) => p.y).voronoi([0, 0, width, height]);
    sites = sites.map((s, k) => {
      const poly = vor.cellPolygon(k);
      return poly ? centroid(poly) : s;
    });
  }
  return sites;
}

/**
 * Points spread by a density grid (digits 0 to 9, `cols` wide): k-means on
 * many random points drawn from the density, so cells are small where the
 * density is high. `small` says where the small pieces go.
 */
export function densitySites(
  width: number,
  height: number,
  n: number,
  density: { cols: number; rows: number; values: string; small: 'detail' | 'flat' },
  rng: Rng,
): Pt[] {
  const { cols, rows, values } = density;
  const weights = Array.from({ length: cols * rows }, (_, k) => {
    const v = Number(values[k] ?? 0);
    return 1 + 0.6 * (density.small === 'detail' ? v : 9 - v);
  });
  const cumulative: number[] = [];
  let total = 0;
  for (const w of weights) cumulative.push((total += w));
  const draw = (): Pt => {
    const r = rng() * total;
    let lo = 0,
      hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < r) lo = mid + 1;
      else hi = mid;
    }
    return { x: ((lo % cols) + rng()) * (width / cols), y: (Math.floor(lo / cols) + rng()) * (height / rows) };
  };
  const samples = Array.from({ length: 24 * n }, draw);
  let sites = samples.slice(0, n);
  for (let round = 0; round < 5; round++) {
    const delaunay = Delaunay.from(sites, (p) => p.x, (p) => p.y);
    const sx = new Float64Array(n);
    const sy = new Float64Array(n);
    const count = new Uint32Array(n);
    let last = 0;
    for (const q of samples) {
      last = delaunay.find(q.x, q.y, last);
      sx[last] += q.x;
      sy[last] += q.y;
      count[last]++;
    }
    sites = sites.map((s, i) => (count[i] ? { x: sx[i] / count[i], y: sy[i] / count[i] } : s));
  }
  return sites;
}

function centroid(poly: ArrayLike<[number, number]> & { length: number }): Pt {
  let a = 0,
    cx = 0,
    cy = 0;
  for (let i = 0; i < poly.length - 1; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  return a === 0 ? { x: poly[0][0], y: poly[0][1] } : { x: cx / (3 * a), y: cy / (3 * a) };
}

/**
 * One edge from a to b, with a tab to either side (the classic shape of
 * genLine, laid along the segment), or straight when too short for a tab.
 */
function edgeCubics(a: Pt, b: Pt, size: number, tabs: boolean, rng: Rng, t: number, j: number): Cubic[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!tabs || len < 0.45 * size) return [lineCubic(a, b)];
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  // The tab is scaled on the edge, but never deeper than on a regular piece.
  const cross = Math.min(len, size) * 0.85;
  const [edge] = genLine(1, len, cross, 0, rng, t, j);
  const map = (p: Pt): Pt => ({ x: a.x + ux * p.x - uy * p.y, y: a.y + uy * p.x + ux * p.y });
  return edge.map((c) => c.map(map) as Cubic);
}

const reverse = (edge: Cubic[]): Cubic[] =>
  edge
    .slice()
    .reverse()
    .map(([p0, p1, p2, p3]) => [p3, p2, p1, p0] as Cubic);

/**
 * Cuts the image into the Voronoi cells of `sites`. `size` is the typical
 * piece size (for tab depth and "too short" edges).
 */
export function cutCells(
  sites: Pt[],
  width: number,
  height: number,
  size: number,
  opts: { seed: number; tabs: boolean; tabSize?: number; jitter?: number; localSize?: boolean },
): CellCut {
  const rng = createRng(opts.seed);
  const t = opts.tabSize ?? 0.1;
  const j = opts.jitter ?? 0.04;
  const vor = Delaunay.from(sites, (p) => p.x, (p) => p.y).voronoi([0, 0, width, height]);
  // Shared vertices can differ in the last bits once clipped: keys are rounded.
  const key = (p: Pt) => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  const onBorder = (p: Pt, q: Pt) =>
    (Math.abs(p.x - q.x) < 1e-6 && (Math.abs(p.x) < 1e-6 || Math.abs(p.x - width) < 1e-6)) ||
    (Math.abs(p.y - q.y) < 1e-6 && (Math.abs(p.y) < 1e-6 || Math.abs(p.y - height) < 1e-6));

  // Edge "from>to" of the first cell to walk it, and which cell owns it.
  const edges = new Map<string, { cubics: Cubic[]; cell: number }>();
  const cuts: Cubic[][] = [];
  const polys: Pt[][] = [];
  for (let i = 0; i < sites.length; i++) {
    const raw = vor.cellPolygon(i);
    let poly: Pt[] = raw ? raw.slice(0, -1).map(([x, y]) => ({ x, y })) : [];
    // Drop repeated points so no edge has zero length.
    poly = poly.filter((p, k) => {
      const q = poly[(k + 1) % poly.length];
      return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6;
    });
    if (polygonArea(poly) < 0) poly.reverse();
    polys.push(poly);
  }

  const pieces: PieceDef[] = [];
  const neighbors = sites.map(() => new Set<number>());
  for (let i = 0; i < sites.length; i++) {
    const poly = polys[i];
    // Pieces of different sizes: tabs follow the size of the piece.
    const tabScale = opts.localSize ? Math.sqrt(Math.abs(polygonArea(poly))) : size;
    const outline: Cubic[] = [];
    let border = false;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      if (onBorder(a, b)) {
        border = true;
        const line = [lineCubic(a, b)];
        outline.push(...line);
        cuts.push(line);
        continue;
      }
      const back = edges.get(`${key(b)}>${key(a)}`);
      if (back) {
        // The neighbour already made this edge: walk it the other way, so both fit exactly.
        outline.push(...reverse(back.cubics));
        neighbors[i].add(back.cell);
        neighbors[back.cell].add(i);
      } else {
        const cubics = edgeCubics(a, b, tabScale, opts.tabs, rng, t, j);
        edges.set(`${key(a)}>${key(b)}`, { cubics, cell: i });
        outline.push(...cubics);
        cuts.push(cubics);
      }
    }
    // Join the ends exactly (rounding in the keys must not leave a gap).
    for (let k = 0; k < outline.length; k++) {
      const next = outline[(k + 1) % outline.length];
      outline[k] = [outline[k][0], outline[k][1], outline[k][2], next[0]];
    }
    const s = sites[i];
    pieces.push({
      id: i,
      // Rough grid cell of the piece, for code that sorts pieces by place.
      row: Math.floor(s.y / size),
      col: Math.floor(s.x / size),
      outline,
      bounds: controlBounds(outline),
      neighbors: [],
      // The middle of the cell: tabs, near the edges, never reach it.
      inside: centroid([...poly, poly[0]].map((q) => [q.x, q.y] as [number, number])),
      border,
    });
  }
  for (const p of pieces) p.neighbors = [...neighbors[p.id]].sort((a, b) => a - b);
  return { pieces, cuts };
}
