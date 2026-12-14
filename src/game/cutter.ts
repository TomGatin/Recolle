import type { PuzzleDef } from '../generator/puzzle';
import { drawAtlasPage, type PieceAtlas } from './textures';

export interface CutterRequest {
  def: PuzzleDef;
  image: ImageBitmap;
  atlas: PieceAtlas;
}

export type CutterReply =
  | { type: 'progress'; fraction: number }
  | { type: 'page'; page: number; bitmap: ImageBitmap }
  | { type: 'done' }
  | { type: 'error'; message: string };

/**
 * Cuts the pieces into atlas pages. A worker does the drawing when the
 * browser lets workers draw (OffscreenCanvas); otherwise the page does it,
 * one page at a time.
 */
export async function cutPieces(
  def: PuzzleDef,
  image: ImageBitmap,
  atlas: PieceAtlas,
  onProgress?: (fraction: number) => void,
): Promise<CanvasImageSource[]> {
  if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
    try {
      return await inWorker(def, image, atlas, onProgress);
    } catch (err) {
      console.warn('Cutting in a worker failed, cutting on the page instead', err);
    }
  }
  return onPage(def, image, atlas, onProgress);
}

/** A worker silent this long is taken for dead (the system may kill it when memory runs low). */
const WORKER_SILENCE_MS = 20_000;

function inWorker(def: PuzzleDef, image: ImageBitmap, atlas: PieceAtlas, onProgress?: (f: number) => void) {
  return new Promise<CanvasImageSource[]>((resolve, reject) => {
    const worker = new Worker(new URL('./cutter.worker.ts', import.meta.url), { type: 'module' });
    const pages: ImageBitmap[] = [];
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const finish = (fn: () => void) => {
      clearTimeout(watchdog);
      worker.terminate();
      fn();
    };
    const wait = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => finish(() => reject(new Error('The cutting worker stopped answering'))), WORKER_SILENCE_MS);
    };
    wait();
    worker.onmessage = (e: MessageEvent<CutterReply>) => {
      wait();
      const m = e.data;
      if (m.type === 'progress') onProgress?.(m.fraction);
      else if (m.type === 'page') pages[m.page] = m.bitmap;
      else if (m.type === 'done') finish(() => resolve(pages));
      else finish(() => reject(new Error(m.message)));
    };
    worker.onerror = (e) => finish(() => reject(new Error(e.message)));
    worker.onmessageerror = () => finish(() => reject(new Error('A cut page could not be received')));
    worker.postMessage({ def, image, atlas } satisfies CutterRequest);
  });
}

async function onPage(def: PuzzleDef, image: ImageBitmap, atlas: PieceAtlas, onProgress?: (f: number) => void) {
  const pages: HTMLCanvasElement[] = [];
  let done = 0;
  for (const [page, size] of atlas.layout.pages.entries()) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, size.w);
    canvas.height = Math.max(1, size.h);
    drawAtlasPage(canvas.getContext('2d')!, page, def, image, atlas, () => done++);
    pages.push(canvas);
    onProgress?.(done / def.pieces.length);
    await new Promise((r) => requestAnimationFrame(r));
  }
  return pages;
}
