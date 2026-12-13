export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Longest side of the image stored for a puzzle. */
export const MAX_IMAGE_SIDE = 4096;

/** Decodes a photo, honouring its EXIF orientation. */
export async function loadImage(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: 'from-image' });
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
    image: await canvasToBlob(big, 0.92),
    thumb: await canvasToBlob(small, 0.8),
    width: big.width,
    height: big.height,
  };
}
