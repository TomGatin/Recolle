import { NATIVE, SITE } from '../native';

/** Who made a picture and where it comes from, shown in the game. */
export interface Credit {
  author: string;
  authorUrl?: string;
  /** Name of the site: Wikimedia Commons, Unsplash, Pexels. */
  source: string;
  /** The picture's page on that site. */
  sourceUrl: string;
  license?: string;
  title?: string;
}

export interface CatalogImage {
  id: string;
  /** Picture to cut, about 2400 px wide. */
  src: string;
  /** Small picture for the grid, about 400 px wide. */
  thumb: string;
  width: number;
  height: number;
  credit: Credit;
}

export interface DailyEntry extends CatalogImage {
  /** Local date, YYYY-MM-DD. */
  date: string;
}

export interface Catalog {
  generatedAt: string;
  themes: Record<string, CatalogImage[]>;
  daily: DailyEntry[];
}

/** Image hosts the app downloads from: they allow it (CORS) and their pictures may be cut. */
export const IMAGE_HOSTS = ['upload.wikimedia.org', 'thumb.wikimedia.org', 'images.unsplash.com', 'images.pexels.com'];

const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const allowedUrl = (v: unknown, hosts: string[]): v is string => {
  if (!str(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && hosts.includes(u.hostname);
  } catch {
    return false;
  }
};
const pageUrl = (v: unknown): v is string => str(v) && /^https:\/\//.test(v);

function parseImage(v: unknown): CatalogImage | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as Record<string, unknown>;
  const c = o.credit as Record<string, unknown> | undefined;
  if (!str(o.id) || !allowedUrl(o.src, IMAGE_HOSTS) || !allowedUrl(o.thumb, IMAGE_HOSTS)) return undefined;
  if (!(Number(o.width) > 0 && Number(o.height) > 0)) return undefined;
  if (!c || !str(c.author) || !str(c.source) || !pageUrl(c.sourceUrl)) return undefined;
  return {
    id: o.id,
    src: o.src,
    thumb: o.thumb,
    width: Number(o.width),
    height: Number(o.height),
    credit: {
      author: c.author,
      authorUrl: pageUrl(c.authorUrl) ? c.authorUrl : undefined,
      source: c.source,
      sourceUrl: c.sourceUrl,
      license: str(c.license) ? c.license : undefined,
      title: str(c.title) ? c.title : undefined,
    },
  };
}

/** Reads a catalog, leaving out any entry that is malformed or points elsewhere than the known hosts. */
export function parseCatalog(json: unknown): Catalog {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const themes: Record<string, CatalogImage[]> = {};
  const rawThemes = (o.themes && typeof o.themes === 'object' ? o.themes : {}) as Record<string, unknown>;
  for (const [id, list] of Object.entries(rawThemes)) {
    if (!Array.isArray(list)) continue;
    const images = list.map(parseImage).filter((x): x is CatalogImage => !!x);
    if (images.length) themes[id] = images;
  }
  const daily = (Array.isArray(o.daily) ? o.daily : [])
    .map((d) => {
      const img = parseImage(d);
      const date = (d as Record<string, unknown>)?.date;
      return img && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { ...img, date } : undefined;
    })
    .filter((x): x is DailyEntry => !!x);
  return { generatedAt: str(o.generatedAt) ? o.generatedAt : '', themes, daily };
}

/**
 * Loads the catalog published with the app. The service worker keeps the
 * last copy, so the puzzle of the day is still known offline.
 */
export async function loadCatalog(): Promise<Catalog | undefined> {
  if (NATIVE) return loadSiteCatalog();
  try {
    const res = await fetch('./catalog.json', { cache: 'no-cache' });
    if (!res.ok) return undefined;
    return parseCatalog(await res.json());
  } catch {
    return undefined;
  }
}

const SITE_CATALOG = 'recolle-catalog';

/**
 * The Android app has no service worker and its own copy would grow old: it
 * reads the catalog from the website and keeps the last copy for offline use.
 */
async function loadSiteCatalog(): Promise<Catalog | undefined> {
  const url = new URL('catalog.json', SITE).href;
  const cache = await caches.open(SITE_CATALOG).catch(() => undefined);
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (res.ok) {
      await cache?.put(url, res.clone());
      return parseCatalog(await res.json());
    }
  } catch {
    // Offline: the last copy below.
  }
  const kept = await cache?.match(url);
  return kept ? parseCatalog(await kept.json()) : undefined;
}
