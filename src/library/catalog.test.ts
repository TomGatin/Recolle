import { describe, expect, it } from 'vitest';
import { parseCatalog } from './catalog';

const good = {
  id: 'w:1',
  src: 'https://upload.wikimedia.org/a.jpg',
  thumb: 'https://upload.wikimedia.org/a-s.jpg',
  width: 2400,
  height: 1600,
  credit: { author: 'Ann', source: 'Wikimedia Commons', sourceUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg', license: 'CC BY-SA 4.0' },
};

describe('parseCatalog', () => {
  it('keeps valid pictures', () => {
    const c = parseCatalog({ generatedAt: 'x', themes: { animaux: [good] }, daily: [{ ...good, date: '2026-12-13' }] });
    expect(c.themes.animaux).toHaveLength(1);
    expect(c.daily[0].date).toBe('2026-12-13');
    expect(c.themes.animaux[0].credit.license).toBe('CC BY-SA 4.0');
  });

  it('leaves out pictures from unknown hosts, without credit or size', () => {
    const c = parseCatalog({
      themes: {
        a: [
          { ...good, src: 'https://evil.example/a.jpg' },
          { ...good, src: 'http://upload.wikimedia.org/a.jpg' },
          { ...good, credit: { source: 'X', sourceUrl: 'https://x' } },
          { ...good, width: 0 },
        ],
        b: 'nope',
      },
      daily: [{ ...good, date: 'tomorrow' }],
    });
    expect(c.themes).toEqual({});
    expect(c.daily).toEqual([]);
  });

  it('survives garbage', () => {
    expect(parseCatalog(null)).toEqual({ generatedAt: '', themes: {}, daily: [] });
  });
});
