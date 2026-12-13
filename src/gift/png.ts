/**
 * Extra data inside a PNG file, in private chunks that image viewers skip:
 * the picture still opens everywhere, and Recolle finds the puzzle in it.
 */
const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function isPng(bytes: Uint8Array): boolean {
  return SIGNATURE.every((b, i) => bytes[i] === b);
}

export interface Chunk {
  /** Four letters; lowercase first letter = can be skipped by viewers. */
  type: string;
  data: Uint8Array;
}

/** Every chunk of a PNG, in order. Throws on a broken file. */
export function readChunks(png: Uint8Array): Chunk[] {
  if (!isPng(png)) throw new Error('Not a PNG file');
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks: Chunk[] = [];
  let at = 8;
  while (at + 12 <= png.length) {
    const length = view.getUint32(at);
    const end = at + 12 + length;
    if (end > png.length) throw new Error('Truncated PNG');
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (view.getUint32(at + 8 + length) !== crc32(png, at + 4, at + 8 + length)) throw new Error(`Bad CRC in ${type}`);
    chunks.push({ type, data: png.subarray(at + 8, at + 8 + length) });
    at = end;
    if (type === 'IEND') break;
  }
  return chunks;
}

/** The same PNG with extra chunks just before its end. */
export function addChunks(png: Uint8Array, extra: Chunk[]): Uint8Array {
  const chunks = readChunks(png);
  const end = chunks.findIndex((c) => c.type === 'IEND');
  const all = [...chunks.slice(0, end), ...extra, ...chunks.slice(end)];
  const size = 8 + all.reduce((n, c) => n + 12 + c.data.length, 0);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out.set(SIGNATURE);
  let at = 8;
  for (const c of all) {
    if (!/^[A-Za-z]{4}$/.test(c.type)) throw new Error(`Bad chunk type ${c.type}`);
    view.setUint32(at, c.data.length);
    for (let i = 0; i < 4; i++) out[at + 4 + i] = c.type.charCodeAt(i);
    out.set(c.data, at + 8);
    view.setUint32(at + 8 + c.data.length, crc32(out, at + 4, at + 8 + c.data.length));
    at += 12 + c.data.length;
  }
  return out;
}
