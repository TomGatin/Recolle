/**
 * Builds public/catalog.json: pictures for each library theme and the plan
 * of the puzzle of the day for the coming weeks. Run by the deploy workflow
 * (every week and on each release) with `node scripts/build_catalog.ts`.
 *
 * Environment (all optional):
 * - UNSPLASH_ACCESS_KEY, PEXELS_API_KEY: add those sources.
 * - PREVIOUS_CATALOG_URL: the published catalog, so days already planned keep their picture.
 * - CATALOG_USER_AGENT: how the script introduces itself to the APIs (with a contact URL).
 *
 * The keys never reach the app: only the finished catalog is published.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseCatalog, type Catalog, type CatalogImage, type DailyEntry } from '../src/library/catalog.ts';
import { dateKey, planDays } from '../src/library/daily.ts';
import { LIBRARY_THEMES } from '../src/library/themes.ts';
import { pexelsEnabled, pexelsSearch } from './sources/pexels.ts';
import { unsplashTopics, unsplashEnabled, unsplashSearch } from './sources/unsplash.ts';
import { wikimediaSearch } from './sources/wikimedia.ts';

const OUT = 'public/catalog.json';
const PER_THEME = 60;

async function attempt<T>(label: string, f: () => Promise<T[]>): Promise<T[]> {
  try {
    const r = await f();
    console.log(`  ${label}: ${r.length}`);
    return r;
  } catch (err) {
    console.warn(`  ${label} failed: ${(err as Error).message}`);
    return [];
  }
}

/** Takes from each source in turn, so a theme mixes them. */
function interleave(lists: CatalogImage[][], max: number): CatalogImage[] {
  const out: CatalogImage[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < max && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const img = l[i];
      if (img && !seen.has(img.id) && out.length < max) {
        seen.add(img.id);
        out.push(img);
      }
    }
  }
  return out;
}

async function previousDaily(): Promise<DailyEntry[]> {
  const url = process.env.PREVIOUS_CATALOG_URL;
  try {
    const json = url ? await (await fetch(url)).json() : JSON.parse(readFileSync(OUT, 'utf8'));
    return parseCatalog(json).daily;
  } catch {
    return [];
  }
}

const themes: Catalog['themes'] = {};
for (const theme of LIBRARY_THEMES) {
  console.log(theme.label);
  const lists: CatalogImage[][] = [];
  for (const search of theme.wikimedia) lists.push(await attempt('Wikimedia Commons', () => wikimediaSearch(search, PER_THEME)));
  if (theme.query && unsplashEnabled()) lists.push(await attempt('Unsplash', () => unsplashSearch(theme.query!)));
  if (theme.query && pexelsEnabled()) lists.push(await attempt('Pexels', () => pexelsSearch(theme.query!)));
  const images = interleave(lists, PER_THEME);
  if (images.length) themes[theme.id] = images;
}

// Unsplash topics picked by its editors make a list of their own for the
// puzzle of the day; without the key, it comes from every theme.
const DAILY_TOPICS = ['nature', 'travel', 'animals', 'wallpapers', 'architecture-interior'];
let pool: CatalogImage[] = [];
if (unsplashEnabled()) {
  console.log('Puzzle of the day');
  pool = await attempt('Unsplash topics', () => unsplashTopics(DAILY_TOPICS));
}
if (!pool.length) pool = Object.values(themes).flat();

const total = Object.values(themes).reduce((n, l) => n + l.length, 0);
if (total === 0) {
  console.error('No picture found: the published catalog is kept as it is.');
  process.exit(1);
}

const catalog: Catalog = {
  generatedAt: new Date().toISOString(),
  themes,
  daily: planDays(await previousDaily(), pool, dateKey(new Date())),
};
mkdirSync('public', { recursive: true });
writeFileSync(OUT, JSON.stringify(catalog));
console.log(`${OUT}: ${total} pictures in ${Object.keys(themes).length} themes, ${catalog.daily.length} days planned.`);
