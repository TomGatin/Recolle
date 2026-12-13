export interface Size {
  w: number;
  h: number;
}

export interface Placement {
  page: number;
  x: number;
  y: number;
}

export interface AtlasLayout {
  placements: Placement[];
  /** Size of each page, cropped to what it holds. */
  pages: Size[];
}

/**
 * Packs rectangles into as few square pages as it can, in rows ("shelves"):
 * tallest first, left to right, a new row when one is full, a new page when
 * the rows reach the bottom. Puzzle pieces are close in size, so rows waste
 * little. `gap` keeps neighbours from bleeding into each other when the
 * texture is sampled.
 */
export function packShelves(sizes: Size[], pageSize: number, gap = 2): AtlasLayout {
  const order = sizes.map((_, i) => i).sort((a, b) => sizes[b].h - sizes[a].h || sizes[b].w - sizes[a].w);
  const placements: Placement[] = new Array(sizes.length);
  const pages: Size[] = [];
  let page = -1;
  let x = 0;
  let y = 0;
  let rowH = 0;
  const newPage = () => {
    page++;
    pages.push({ w: 0, h: 0 });
    x = y = rowH = 0;
  };
  for (const i of order) {
    const { w, h } = sizes[i];
    if (w > pageSize || h > pageSize) throw new Error(`Rectangle ${w}×${h} does not fit a ${pageSize} page`);
    if (page < 0) newPage();
    if (x + w > pageSize) {
      x = 0;
      y += rowH + gap;
      rowH = 0;
    }
    if (y + h > pageSize) newPage();
    placements[i] = { page, x, y };
    const p = pages[page];
    p.w = Math.max(p.w, x + w);
    p.h = Math.max(p.h, y + h);
    x += w + gap;
    rowH = Math.max(rowH, h);
  }
  return { placements, pages };
}
