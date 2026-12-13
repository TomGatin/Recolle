import Dexie, { type Table } from 'dexie';
import type { BoardState } from '../game/board';
import type { PuzzleParams } from '../generator/puzzle';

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
  /** Total play time, in milliseconds. */
  elapsedMs: number;
  progress: number;
  completedAt?: number;
}

class RecolleDB extends Dexie {
  puzzles!: Table<PuzzleRecord, string>;

  constructor() {
    super('recolle');
    this.version(1).stores({ puzzles: 'id, updatedAt' });
  }
}

export const db = new RecolleDB();

export function listPuzzles(): Promise<PuzzleRecord[]> {
  return db.puzzles.orderBy('updatedAt').reverse().toArray();
}

export const getPuzzle = (id: string) => db.puzzles.get(id);
export const savePuzzle = (rec: PuzzleRecord) => db.puzzles.put(rec);
export const deletePuzzle = (id: string) => db.puzzles.delete(id);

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
