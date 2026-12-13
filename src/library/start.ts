import { gridFor } from '../generator/puzzle';
import { randomSeed } from '../generator/rng';
import { loadImage, prepareImage } from '../image/process';
import { getPuzzle, savePuzzle } from '../storage/db';
import type { DailyEntry } from './catalog';
import { DAILY_PIECES } from './daily';
import { downloadImage } from './fetch';

export const dailyId = (date: string) => `daily-${date}`;

/**
 * Opens the puzzle of the day: the saved one if it was started, else a new
 * puzzle of the whole picture with the fixed number of pieces.
 */
export async function startDaily(entry: DailyEntry, onProgress?: (f: number) => void): Promise<string> {
  const id = dailyId(entry.date);
  if (await getPuzzle(id)) return id;
  const file = await downloadImage(entry.src, onProgress);
  const bitmap = await loadImage(file);
  const prepared = await prepareImage(bitmap, { x: 0, y: 0, w: bitmap.width, h: bitmap.height });
  bitmap.close();
  const { cols, rows } = gridFor(DAILY_PIECES, prepared.width / prepared.height);
  const now = Date.now();
  const [y, m, d] = entry.date.split('-').map(Number);
  await savePuzzle({
    id,
    title: `Puzzle du ${new Date(y, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`,
    createdAt: now,
    updatedAt: now,
    image: prepared.image,
    thumb: prepared.thumb,
    params: { width: prepared.width, height: prepared.height, cols, rows, seed: randomSeed(), style: 'classic' },
    elapsedMs: 0,
    progress: 0,
    source: 'daily',
    credit: entry.credit,
    dailyDate: entry.date,
  });
  return id;
}
