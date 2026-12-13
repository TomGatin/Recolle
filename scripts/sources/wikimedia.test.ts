import { describe, expect, it } from 'vitest';
import { parseArtist } from './wikimedia';

describe('parseArtist', () => {
  it('takes the first link to a person', () => {
    expect(parseArtist('<bdi><a href="https://www.wikidata.org/wiki/Q1" class="x">Diego Delso</a></bdi>')).toEqual({
      author: 'Diego Delso',
      authorUrl: 'https://www.wikidata.org/wiki/Q1',
    });
    expect(parseArtist('<a href="//commons.wikimedia.org/wiki/User:Ann">Ann</a>').authorUrl).toBe(
      'https://commons.wikimedia.org/wiki/User:Ann',
    );
  });

  it('skips links to the file and keeps a short name', () => {
    const html =
      'This Photo was taken by Timothy A. Gonsalves . Feel free to use my photos <a href="https://upload.wikimedia.org/x.jpg">here</a>';
    expect(parseArtist(html)).toEqual({ author: 'Timothy A. Gonsalves' });
  });

  it('has a fallback', () => {
    expect(parseArtist('')).toEqual({ author: 'Contributeur Wikimedia' });
  });
});
