// Loading the catalog in the app. Kept apart from catalog.ts, which the
// catalog script (scripts/build_catalog.ts) also runs in Node.
import { NATIVE, SITE } from '../native';
import { parseCatalog, type Catalog } from './catalog';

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
