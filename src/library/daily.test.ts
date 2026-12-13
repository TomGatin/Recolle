import { describe, expect, it } from 'vitest';
import type { Catalog, CatalogImage } from './catalog';
import { dailyFor, dateKey, planDays, streak, upcoming } from './daily';

const img = (id: string): CatalogImage => ({
  id,
  src: `https://upload.wikimedia.org/${id}.jpg`,
  thumb: `https://upload.wikimedia.org/${id}-s.jpg`,
  width: 4,
  height: 3,
  credit: { author: 'A', source: 'Wikimedia Commons', sourceUrl: 'https://commons.wikimedia.org/' },
});
const pool = Array.from({ length: 10 }, (_, i) => img(`p${i}`));

describe('puzzle of the day', () => {
  it('writes local dates', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('uses the planned picture, or still picks one from the date', () => {
    const catalog: Catalog = { generatedAt: '', themes: { a: pool }, daily: [{ ...pool[3], date: '2026-12-13' }] };
    expect(dailyFor(catalog, '2026-12-13')!.id).toBe('p3');
    expect(dailyFor(catalog, '2027-03-01')!.id).toBe('p3');
    const noPlan: Catalog = { ...catalog, daily: [] };
    expect(dailyFor(noPlan, '2027-03-01')!.id).toBe(dailyFor(noPlan, '2027-03-01')!.id);
    expect(dailyFor({ generatedAt: '', themes: {}, daily: [] }, '2027-03-01')).toBeUndefined();
  });

  it('lists the next seven days', () => {
    const plan = planDays([], pool, '2026-12-13');
    const days = upcoming({ generatedAt: '', themes: {}, daily: plan }, '2026-12-13');
    expect(days.map((d) => d.date)).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20',
    ]);
  });

  it('keeps planned days and avoids repeats', () => {
    const big = Array.from({ length: 30 }, (_, i) => img(`b${i}`));
    const first = planDays([], big, '2026-12-13', 7);
    const second = planDays(first, [...big].reverse(), '2026-12-15', 7);
    for (const d of first.filter((d) => d.date >= '2026-12-14')) {
      expect(second.find((s) => s.date === d.date)!.id).toBe(d.id);
    }
    const ids = second.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('counts the days in a row', () => {
    expect(streak(['2026-12-11', '2026-12-12', '2026-12-13'], '2026-12-13')).toBe(3);
    expect(streak(['2026-12-11', '2026-12-12'], '2026-12-13')).toBe(2);
    expect(streak(['2026-12-10', '2026-12-12'], '2026-12-13')).toBe(1);
    expect(streak(['2026-12-10'], '2026-12-13')).toBe(0);
    expect(streak(['2026-02-28', '2026-03-01'], '2026-03-01')).toBe(2);
  });
});
