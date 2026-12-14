import { pieceTotal } from '../generator/puzzle';
import { savePuzzle, type PuzzleRecord } from '../storage/db';
import { packGift, unpackGift } from './gift';
import { giftPayload, isPdf, makeGiftPdf } from './pdf';

const APP_URL = 'tomgatin.github.io/Recolle';

/** The gift card: the picture blurred, so the surprise stays whole, and a few words. */
async function drawCard(rec: PuzzleRecord, from?: string): Promise<{ jpeg: Uint8Array; width: number; height: number }> {
  const bitmap = await createImageBitmap(rec.image);
  const w = 1080;
  const h = Math.round(Math.min(1.4, Math.max(0.7, bitmap.height / bitmap.width)) * w);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const s = Math.max(w / bitmap.width, h / bitmap.height);
  ctx.filter = 'blur(40px) saturate(1.2)';
  ctx.drawImage(bitmap, (w - bitmap.width * s) / 2, (h - bitmap.height * s) / 2, bitmap.width * s, bitmap.height * s);
  bitmap.close();
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(15, 12, 25, 0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  ctx.font = `800 96px ${font}`;
  ctx.fillText('Un puzzle pour toi', w / 2, h / 2 - 40, w - 80);
  ctx.font = `500 44px ${font}`;
  const count = pieceTotal(rec.params);
  ctx.fillText(from ? `de la part de ${from}, ${count} pièces` : `${count} pièces`, w / 2, h / 2 + 40, w - 80);
  ctx.font = `500 30px ${font}`;
  ctx.fillText('Pour l’ouvrir : appuie longuement sur ce document,', w / 2, h - 170, w - 80);
  ctx.fillText('puis Partager, puis Recolle.', w / 2, h - 128, w - 80);
  ctx.fillText(`Pas encore Recolle ? ${APP_URL}`, w / 2, h - 64, w - 80);
  const blob = await new Promise<Blob>((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error('JPEG'))), 'image/jpeg', 0.88));
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: w, height: h };
}

/** The smallest PNG, to carry the puzzle's chunks inside the PDF. */
async function blankPng(): Promise<Uint8Array> {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const blob = await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('PNG'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * A PDF that carries the puzzle, ready to send: messaging apps pass a PDF
 * on untouched, as a document, while they recompress pictures.
 */
export async function giftFile(rec: PuzzleRecord, message?: string, from?: string): Promise<File> {
  const card = await drawCard(rec, from);
  const image = new Uint8Array(await rec.image.arrayBuffer());
  const payload = packGift(
    await blankPng(),
    { v: 1, title: rec.title, params: { ...rec.params }, message, from, credit: rec.credit },
    image,
  );
  const pdf = makeGiftPdf(card.jpeg, card.width, card.height, payload);
  return new File([pdf as BlobPart], 'Un puzzle pour toi.pdf', { type: 'application/pdf' });
}

/** True for a PDF, whatever the app that passed it called it. */
export async function looksLikePdf(file: Blob & { name?: string }): Promise<boolean> {
  if (file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf')) return true;
  return isPdf(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
}

/**
 * If the file is a gift card, saves its puzzle and returns its id;
 * otherwise nothing (the file is an ordinary picture).
 */
export async function openGift(file: Blob): Promise<string | undefined> {
  if (file.size < 60) return undefined;
  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
  // A PDF gift (and the PNG cards of the first version) are both read.
  if (isPdf(bytes)) {
    const payload = await giftPayload(bytes);
    if (!payload) return undefined;
    bytes = payload;
  }
  const found = unpackGift(bytes);
  if (!found) return undefined;
  const { data } = found;
  const image = new Blob([found.image as BlobPart], { type: 'image/jpeg' });
  const id = crypto.randomUUID();
  const now = Date.now();
  await savePuzzle({
    id,
    title: data.title,
    createdAt: now,
    updatedAt: now,
    image,
    thumb: await thumbnail(image),
    params: data.params,
    elapsedMs: 0,
    progress: 0,
    source: 'gift',
    credit: data.credit,
    gift: { message: data.message, from: data.from },
  });
  return id;
}

async function thumbnail(image: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  const s = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * s));
  canvas.height = Math.max(1, Math.round(bitmap.height * s));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error('JPEG'))), 'image/jpeg', 0.8));
}
