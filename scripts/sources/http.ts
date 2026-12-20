/** Polite HTTP for the catalog script: one request at a time, a pause between them, retries on "too many requests". */

const USER_AGENT = process.env.CATALOG_USER_AGENT || 'Recolle catalog builder/1.0';
let last = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function getJson<T>(url: string, headers: Record<string, string> = {}, pauseMs = 1000): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const wait = last + pauseMs - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT, ...headers } });
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      const retry = Number(res.headers.get('retry-after')) || 10 * (attempt + 1);
      console.warn(`  ${res.status} from ${new URL(url).host}, retrying in ${retry} s`);
      await sleep(retry * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${new URL(url).host}`);
    return (await res.json()) as T;
  }
}

/** Plain text from a bit of HTML (Wikimedia puts links in author names). */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words that keep a picture out of a family puzzle library. */
const AVOID = /\b(flood|dead|death|war|corpse|carcass|hunt|injur|blood|slaughter|disaster|skull|kill|wound|execution|battle|nude|naked)/i;

export const suitable = (...texts: Array<string | undefined>) => !texts.some((t) => t && AVOID.test(t));

/** Width of the library's pictures: sharp enough to zoom on a 500-piece puzzle. */
export const LIBRARY_WIDTH = 4000;
