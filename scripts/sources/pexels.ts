import type { CatalogImage } from '../../src/library/catalog.ts';
import { getJson, LIBRARY_WIDTH, suitable } from './http.ts';

/** Pexels, when PEXELS_API_KEY is set (a GitHub secret). Its licence allows changes. */
interface Photo {
  id: number;
  width: number;
  height: number;
  url: string;
  alt?: string;
  photographer: string;
  photographer_url: string;
  src: { original: string; medium: string };
}

export const pexelsEnabled = () => !!process.env.PEXELS_API_KEY;

export async function pexelsSearch(query: string): Promise<CatalogImage[]> {
  const q = new URLSearchParams({ query, per_page: '30', orientation: 'landscape' });
  const data = await getJson<{ photos: Photo[] }>(`https://api.pexels.com/v1/search?${q}`, {
    Authorization: process.env.PEXELS_API_KEY!,
  });
  return data.photos
    .filter((p) => suitable(p.alt))
    .map((p) => {
      const w = Math.min(LIBRARY_WIDTH, p.width);
      return {
        id: `pexels:${p.id}`,
        src: `${p.src.original}?cs=tinysrgb&w=${w}`,
        thumb: p.src.medium,
        width: w,
        height: Math.round((w * p.height) / p.width),
        credit: {
          author: p.photographer,
          authorUrl: p.photographer_url,
          source: 'Pexels',
          sourceUrl: p.url,
          license: 'Licence Pexels',
          title: p.alt || undefined,
        },
      };
    });
}
