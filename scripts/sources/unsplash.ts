import type { CatalogImage } from '../../src/library/catalog.ts';
import { getJson, LIBRARY_WIDTH, suitable } from './http.ts';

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
  // Big enough to zoom on a 500-piece puzzle without seeing pixels.
  const w = Math.min(LIBRARY_WIDTH, p.width);
  return {
    id: `unsplash:${p.id}`,
    src: `${p.urls.raw}&w=${w}&q=90&fm=jpg&fit=max`,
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

/**
 * Photos of Unsplash topics, which its editors pick by hand: the list for the
 * puzzle of the day, apart from the library and with nothing to maintain.
 */
export async function unsplashTopics(slugs: string[], perTopic = 30): Promise<CatalogImage[]> {
  const out: CatalogImage[] = [];
  for (const slug of slugs) {
    const q = new URLSearchParams({ per_page: String(perTopic), orientation: 'landscape', order_by: 'popular' });
    try {
      const photos = await get<Photo[]>(`/topics/${encodeURIComponent(slug)}/photos?${q}`);
      out.push(...photos.map(toImage).filter((x): x is CatalogImage => !!x));
    } catch (err) {
      // A topic renamed on Unsplash must not cost the others.
      console.warn(`  Unsplash topic ${slug}: ${(err as Error).message}`);
    }
  }
  return out;
}
