import type { CatalogImage } from '../../src/library/catalog.ts';
import { getJson, suitable } from './http.ts';

/**
 * Unsplash, when UNSPLASH_ACCESS_KEY is set (a GitHub secret). Its licence
 * allows changes; credit links carry the referral tags it asks for.
 */
const API = 'https://api.unsplash.com';
const REF = 'utm_source=recolle&utm_medium=referral';

interface Photo {
  id: string;
  width: number;
  height: number;
  alt_description?: string;
  description?: string;
  urls: { raw: string; small: string };
  links: { html: string };
  user: { name: string; links: { html: string } };
}

const key = () => process.env.UNSPLASH_ACCESS_KEY;
export const unsplashEnabled = () => !!key();

function toImage(p: Photo): CatalogImage | undefined {
  if (!suitable(p.alt_description, p.description)) return undefined;
  const w = Math.min(2400, p.width);
  return {
    id: `unsplash:${p.id}`,
    src: `${p.urls.raw}&w=${w}&q=80&fm=jpg&fit=max`,
    thumb: p.urls.small,
    width: w,
    height: Math.round((w * p.height) / p.width),
    credit: {
      author: p.user.name,
      authorUrl: `${p.user.links.html}?${REF}`,
      source: 'Unsplash',
      sourceUrl: `${p.links.html}?${REF}`,
      license: 'Licence Unsplash',
      title: p.alt_description ?? undefined,
    },
  };
}

const get = <T>(path: string) => getJson<T>(`${API}${path}`, { Authorization: `Client-ID ${key()}`, 'Accept-Version': 'v1' });

export async function unsplashSearch(query: string): Promise<CatalogImage[]> {
  const q = new URLSearchParams({ query, per_page: '30', orientation: 'landscape', content_filter: 'high' });
  const data = await get<{ results: Photo[] }>(`/search/photos?${q}`);
  return data.results.map(toImage).filter((x): x is CatalogImage => !!x);
}

/** Every photo of a collection (the developer's list for the puzzle of the day). */
export async function unsplashCollection(id: string): Promise<CatalogImage[]> {
  const out: CatalogImage[] = [];
  for (let page = 1; page <= 10; page++) {
    const photos = await get<Photo[]>(`/collections/${encodeURIComponent(id)}/photos?per_page=30&page=${page}`);
    out.push(...photos.map(toImage).filter((x): x is CatalogImage => !!x));
    if (photos.length < 30) break;
  }
  return out;
}
