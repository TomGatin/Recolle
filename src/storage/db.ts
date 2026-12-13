import Dexie, { type Table } from 'dexie';
import type { BoardState, ReplayLog } from '../game/board';
import type { PuzzleParams } from '../generator/puzzle';
import type { Credit } from '../library/catalog';

export interface PuzzleRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  /** Cropped photo, as JPEG. */
  image: Blob;
  thumb: Blob;
  params: PuzzleParams;
  state?: BoardState;
  /** Every move of the game, to watch it again (games started before step 7 have none). */
  replay?: ReplayLog;
  /** Taquin and swap: the tile in each cell, and the moves made so far. */
  tiles?: { tiles: number[]; moves: number };
  /** Total play time, in milliseconds. */
  elapsedMs: number;
  progress: number;
  completedAt?: number;
  /** Where the picture comes from (missing: an imported photo). */
  source?: 'import' | 'library' | 'daily' | 'gift';
  /** Author and site of a library picture, shown in the game. */
  credit?: Credit;
  /** A puzzle received as a gift: the words shown at the end. */
  gift?: { message?: string; from?: string };
  /** For the puzzle of the day: its date, YYYY-MM-DD. */
  dailyDate?: string;
}

/** One app setting (theme, and later sound, vibration…). */
export interface SettingRecord {
  key: string;
  value: unknown;
}

class RecolleDB extends Dexie {
  puzzles!: Table<PuzzleRecord, string>;
  settings!: Table<SettingRecord, string>;

  constructor() {
    super('recolle');
    this.version(1).stores({ puzzles: 'id, updatedAt' });
    this.version(2).stores({ settings: 'key' });
  }
}

export const db = new RecolleDB();

export function listPuzzles(): Promise<PuzzleRecord[]> {
  return db.puzzles.orderBy('updatedAt').reverse().toArray();
}

export const getPuzzle = (id: string) => db.puzzles.get(id);
export const savePuzzle = (rec: PuzzleRecord) => db.puzzles.put(rec);
export const deletePuzzle = (id: string) => db.puzzles.delete(id);

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const rec = await db.settings.get(key);
  return rec === undefined ? fallback : (rec.value as T);
}

export const setSetting = (key: string, value: unknown) => db.settings.put({ key, value });

/** Asks the browser not to evict our data when storage runs low. */
export async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Not available: data is still stored normally.
  }
}
