import type { Catalog } from './catalog';
import { dateKey, upcoming } from './daily';

/** Pictures of the coming puzzles of the day, kept for offline use. */
const DAILY_CACHE = 'recolle-daily';

/**
 * Downloads a library picture, reporting progress (0 to 1) when the size
 * is known. A picture kept for the puzzle of the day is taken from the cache.
 */
export async function downloadImage(url: string, onProgress?: (f: number) => void): Promise<File> {
  let res = await caches?.match(url).catch(() => undefined);
  if (!res) res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const type = res.headers.get('content-type') || 'image/jpeg';
  if (!res.body || !total || !onProgress) return new File([await res.blob()], 'image.jpg', { type });
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress(Math.min(1, got / total));
  }
  return new File(parts as BlobPart[], 'image.jpg', { type });
}

/** A picture from the cache when it is there (offline), else its address. */
export async function cachedUrl(url: string): Promise<string> {
  const res = await caches?.match(url).catch(() => undefined);
  return res ? URL.createObjectURL(await res.blob()) : url;
}

/**
 * Keeps the pictures of today's and the next 7 days' puzzles, so the puzzle
 * of the day works offline for a week, and forgets the older ones.
 */
export async function keepDailyPictures(catalog: Catalog, now = new Date()): Promise<void> {
  if (!('caches' in window) || !navigator.onLine) return;
  const today = dateKey(now);
  const wanted = [catalog.daily.find((d) => d.date === today), ...upcoming(catalog, today)].filter((d) => !!d);
  const urls = new Set(wanted.flatMap((d) => [d.src, d.thumb]));
  const cache = await caches.open(DAILY_CACHE);
  for (const req of await cache.keys()) if (!urls.has(req.url)) await cache.delete(req);
  for (const url of urls) {
    if (await cache.match(url)) continue;
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (res.ok) await cache.put(url, res);
    } catch {
      // Offline or refused: tried again next time the app opens.
    }
  }
}
