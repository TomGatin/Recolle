import type { CatalogImage } from '../../src/library/catalog.ts';
import { getJson, stripHtml, suitable } from './http.ts';

/**
 * Wikimedia Commons: no key needed. Featured pictures are the community's
 * best, all under free licences that allow changes (cutting) with credit.
 */
const API = 'https://commons.wikimedia.org/w/api.php';
const FREE = /^(cc0|public domain|pd\b|pd-|gfdl|cc[ -]by(-sa)?[ -]\d)/i;

interface Meta {
  value?: string;
}
interface Page {
  title: string;
  imageinfo?: Array<{
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    width: number;
    height: number;
    descriptionurl: string;
    extmetadata?: Record<string, Meta>;
  }>;
}

export async function wikimediaSearch(search: string, limit = 60): Promise<CatalogImage[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'search',
    gsrsearch: `filetype:bitmap ${search}`,
    gsrnamespace: '6',
    gsrlimit: String(Math.min(limit * 2, 100)),
    prop: 'imageinfo',
    iiprop: 'url|size|extmetadata',
    // A standard Wikimedia thumbnail width, close to LIBRARY_WIDTH.
    iiurlwidth: '3840',
    iiextmetadatafilter: 'Artist|LicenseShortName|ObjectName|ImageDescription',
  });
  const data = await getJson<{ error?: { info: string }; query?: { pages?: Record<string, Page & { index?: number }> } }>(
    `${API}?${params}`,
    {},
    1500,
  );
  if (data.error) throw new Error(data.error.info);
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const out: CatalogImage[] = [];
  for (const p of pages) {
    const info = p.imageinfo?.[0];
    if (!info?.thumburl) continue;
    const m = info.extmetadata ?? {};
    const license = stripHtml(m.LicenseShortName?.value ?? '');
    if (!FREE.test(license)) continue;
    if (info.width < 1600 || info.width / info.height > 2.2 || info.height / info.width > 1.6) continue;
    const title = stripHtml(m.ObjectName?.value ?? '') || p.title.replace(/^File:/, '').replace(/\.\w+$/, '');
    if (!suitable(title, stripHtml(m.ImageDescription?.value ?? ''))) continue;
    const { author, authorUrl } = parseArtist(m.Artist?.value ?? '');
    out.push({
      id: `wikimedia:${p.title}`,
      src: info.thumburl,
      thumb: info.thumburl.replace(/\/\d+px-/, '/500px-'),
      width: info.thumbwidth ?? info.width,
      height: info.thumbheight ?? info.height,
      credit: {
        author,
        authorUrl,
        source: 'Wikimedia Commons',
        sourceUrl: info.descriptionurl,
        license,
        title: title.slice(0, 120),
      },
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The author from Commons' "Artist" field: the text of its first link to a
 * person (not to the file), else its first short sentence.
 */
export function parseArtist(html: string): { author: string; authorUrl?: string } {
  for (const m of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi)) {
    const href = m[1].replace(/&amp;/g, '&');
    const url = href.startsWith('//') ? `https:${href}` : href;
    const name = stripHtml(m[2]);
    if (!name || /upload\.wikimedia\.org/.test(url)) continue;
    return { author: name.slice(0, 60), authorUrl: /^https:\/\//.test(url) ? url : undefined };
  }
  const text = stripHtml(html).split(/(?<=\w{2})\s*\.\s/)[0].replace(/^(this )?photo (was )?taken by /i, '');
  return { author: text.slice(0, 60) || 'Contributeur Wikimedia' };
}
