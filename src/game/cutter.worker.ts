/// <reference lib="webworker" />
import type { PuzzleDef } from '../generator/puzzle';
import { drawAtlasPage, type PieceAtlas } from './textures';
import type { CutterReply, CutterRequest } from './cutter';

/**
 * Draws the atlas pages away from the page's thread, so the screen stays
 * smooth while a big puzzle is being cut.
 */
const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (e: MessageEvent<CutterRequest>) => {
  const { def, image, atlas } = e.data as { def: PuzzleDef; image: ImageBitmap; atlas: PieceAtlas };
  const total = def.pieces.length;
  let done = 0;
  const post = (m: CutterReply, transfer: Transferable[] = []) => scope.postMessage(m, transfer);
  try {
    atlas.layout.pages.forEach((size, page) => {
      const canvas = new OffscreenCanvas(Math.max(1, size.w), Math.max(1, size.h));
      drawAtlasPage(canvas.getContext('2d')!, page, def, image, atlas, () => {
        if (++done % 24 === 0) post({ type: 'progress', fraction: done / total });
      });
      const bitmap = canvas.transferToImageBitmap();
      post({ type: 'page', page, bitmap }, [bitmap]);
    });
    post({ type: 'done' });
  } catch (err) {
    post({ type: 'error', message: String(err) });
  }
};
