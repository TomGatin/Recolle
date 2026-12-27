import { note } from '../debug/log';

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Longest side of the image stored for a puzzle. */
export const MAX_IMAGE_SIDE = 4096;

/** Safari on iPhone and iPad gives a blank canvas above this many pixels. */
const MAX_CANVAS_AREA = 4096 * 4096;

/** Decodes a photo, honouring its EXIF orientation. */
export async function loadImage(file: Blob): Promise<ImageBitmap> {
  note(`Image: ${file.type || 'unknown type'}, ${Math.round(file.size / 1024)} KB`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    // Safari 16 does not know 'from-image' and refuses every picture. Without
    // the option it may ignore the EXIF orientation, so an <img> reads it.
    note(`createImageBitmap refused the image, trying <img>: ${err}`);
    bitmap = await loadWithImg(file);
  }
  note(`Image decoded: ${bitmap.width} x ${bitmap.height}`);
  return bitmap;
}

/** Decodes with an <img>, which turns the photo upright in every browser. */
async function loadWithImg(file: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) throw new Error('The image has no size');
    const s = Math.min(1, Math.sqrt(MAX_CANVAS_AREA / (w * h)));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(w * s));
    c.height = Math.max(1, Math.floor(h * s));
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const bitmap = await createImageBitmap(c);
    // Frees the memory now: Safari keeps canvases for a while.
    c.width = c.height = 0;
    return bitmap;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))), 'image/jpeg', quality),
  );
}

function drawScaled(src: CanvasImageSource, crop: CropRect, maxSide: number): HTMLCanvasElement {
  const s = Math.min(1, maxSide / Math.max(crop.w, crop.h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(crop.w * s));
  c.height = Math.max(1, Math.round(crop.h * s));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height);
  return c;
}

/** Crops and downscales the photo, and makes its thumbnail. */
export async function prepareImage(
  src: ImageBitmap,
  crop: CropRect,
): Promise<{ image: Blob; thumb: Blob; width: number; height: number }> {
  const big = drawScaled(src, crop, MAX_IMAGE_SIDE);
  const small = drawScaled(big, { x: 0, y: 0, w: big.width, h: big.height }, 360);
  return {
    image: await canvasToBlob(big, 0.95),
    thumb: await canvasToBlob(small, 0.8),
    width: big.width,
    height: big.height,
  };
}
