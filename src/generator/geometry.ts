export interface Pt {
  x: number;
  y: number;
}

/** Cubic Bézier curve: start, two control points, end. */
export type Cubic = [Pt, Pt, Pt, Pt];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function lineCubic(a: Pt, b: Pt): Cubic {
  return [
    a,
    { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 },
    { x: a.x + (2 * (b.x - a.x)) / 3, y: a.y + (2 * (b.y - a.y)) / 3 },
    b,
  ];
}

/** An edge walked the other way: segments reversed and points reversed. */
export function reverseEdge(edge: Cubic[]): Cubic[] {
  return edge
    .slice()
    .reverse()
    .map(([p0, p1, p2, p3]) => [p3, p2, p1, p0] as Cubic);
}

export function cubicPoint([p0, p1, p2, p3]: Cubic, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

/** Approximates an outline of cubics with a polygon (for hit-testing and tests). */
export function flatten(outline: Cubic[], stepsPerCubic = 10): Pt[] {
  const pts: Pt[] = [];
  for (const c of outline) {
    for (let i = 0; i < stepsPerCubic; i++) pts.push(cubicPoint(c, i / stepsPerCubic));
  }
  return pts;
}

/**
 * Bounding box: a cubic stays inside the convex hull of its control points,
 * so the box of the control points always contains it.
 */
export function controlBounds(outline: Cubic[]): Rect {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const c of outline) {
    for (const p of c) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** Signed area (shoelace formula); positive for a clockwise outline in screen space. */
export function polygonArea(pts: Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** Traces an outline into a Path2D or canvas context, offset by (dx, dy). */
export function tracePath(
  ctx: Pick<CanvasPath, 'moveTo' | 'bezierCurveTo' | 'closePath'>,
  outline: Cubic[],
  dx = 0,
  dy = 0,
): void {
  ctx.moveTo(outline[0][0].x + dx, outline[0][0].y + dy);
  for (const [, c1, c2, p] of outline) {
    ctx.bezierCurveTo(c1.x + dx, c1.y + dy, c2.x + dx, c2.y + dy, p.x + dx, p.y + dy);
  }
  ctx.closePath();
}

/** SVG path data for an open or closed run of cubics, mapped by (x, y) => (x * sx + dx, y * sy + dy). */
export function svgPath(cubics: Cubic[], closed: boolean, sx = 1, sy = 1, dx = 0, dy = 0): string {
  const f = (p: Pt) => `${+(p.x * sx + dx).toFixed(4)} ${+(p.y * sy + dy).toFixed(4)}`;
  let d = `M${f(cubics[0][0])}`;
  for (const [, c1, c2, p] of cubics) d += `C${f(c1)} ${f(c2)} ${f(p)}`;
  return closed ? `${d}Z` : d;
}
