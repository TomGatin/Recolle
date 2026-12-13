import type { Catalog, CatalogImage, DailyEntry } from './catalog';

/** The puzzle of the day always has this many pieces. */
export const DAILY_PIECES = 100;

const DAY = 86_400_000;

/** Local date as YYYY-MM-DD. */
export function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Days since 1970-01-01 for a YYYY-MM-DD key (calendar days, no time zone). */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

export function keyFromDay(n: number): string {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

/**
 * The puzzle for a date. The catalog lists the coming weeks day by day; if
 * it is too old to have the date, a picture is still chosen from the date,
 * so everyone gets the same one all day.
 */
export function dailyFor(catalog: Catalog, key: string): DailyEntry | undefined {
  const exact = catalog.daily.find((d) => d.date === key);
  if (exact) return exact;
  const pool: CatalogImage[] = catalog.daily.length ? catalog.daily : Object.values(catalog.themes).flat();
  if (!pool.length) return undefined;
  const n = dayNumber(key);
  return { ...pool[((n % pool.length) + pool.length) % pool.length], date: key };
}

/** The puzzles of the next `days` days, starting tomorrow (to keep them for offline use). */
export function upcoming(catalog: Catalog, key: string, days = 7): DailyEntry[] {
  const n = dayNumber(key);
  const out: DailyEntry[] = [];
  for (let i = 1; i <= days; i++) {
    const e = dailyFor(catalog, keyFromDay(n + i));
    if (e) out.push(e);
  }
  return out;
}

/** Days in a row with the puzzle of the day finished, up to today (or yesterday, if today is not done yet). */
export function streak(done: Iterable<string>, today: string): number {
  const days = new Set([...done].map(dayNumber));
  let n = dayNumber(today);
  if (!days.has(n)) n--;
  let count = 0;
  while (days.has(n)) {
    count++;
    n--;
  }
  return count;
}

/**
 * Plans the puzzles of the coming days for the catalog script. Days already
 * planned keep their picture, so a new catalog never changes today's puzzle;
 * new days take pictures not used in the last `gap` days, picked from the
 * date so the result does not depend on when the script runs.
 */
export function planDays(previous: DailyEntry[], pool: CatalogImage[], today: string, ahead = 28, gap = 60): DailyEntry[] {
  if (!pool.length) return previous.filter((d) => dayNumber(d.date) >= dayNumber(today) - 1);
  const t = dayNumber(today);
  const byDate = new Map(previous.map((d) => [d.date, d]));
  const out: DailyEntry[] = [];
  const recent: string[] = previous.filter((d) => dayNumber(d.date) < t - 1).map((d) => d.id);
  for (let n = t - 1; n <= t + ahead; n++) {
    const date = keyFromDay(n);
    const kept = byDate.get(date);
    if (kept) {
      out.push(kept);
      recent.push(kept.id);
      continue;
    }
    const used = new Set(recent.slice(-gap));
    const free = pool.filter((p) => !used.has(p.id));
    const choices = free.length ? free : pool;
    const pick = choices[hash(date) % choices.length];
    out.push({ ...pick, date });
    recent.push(pick.id);
  }
  return out;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
