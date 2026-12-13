import { describe, expect, it } from 'vitest';
import { packGift, unpackGift, type GiftData } from './gift';
import { deflateSync } from 'node:zlib';
import { addChunks, crc32, readChunks } from './png';

/** A real one-pixel PNG, built chunk by chunk. */
function onePixel(): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
    return out;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', new Uint8Array(deflateSync(new Uint8Array([0, 0, 0, 0, 0])))),
    chunk('IEND', new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, (at += p.length) - p.length);
  return out;
}
const PIXEL = onePixel();

const gift: GiftData = {
  v: 1,
  title: 'La mer',
  params: { width: 1200, height: 900, cols: 8, rows: 6, seed: 42, style: 'free', mode: 'mystery' },
  message: 'Joyeux anniversaire !',
  from: 'Tom',
};

describe('png chunks', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('adds chunks before the end, and the file stays a valid PNG', () => {
    const out = addChunks(PIXEL, [{ type: 'teSt', data: new Uint8Array([1, 2, 3]) }]);
    const types = readChunks(out).map((c) => c.type);
    expect(types).toEqual(['IHDR', 'IDAT', 'teSt', 'IEND']);
  });

  it('rejects a damaged file', () => {
    const out = addChunks(PIXEL, [{ type: 'teSt', data: new Uint8Array([1, 2, 3]) }]);
    out[out.length - 20] ^= 0xff;
    expect(() => readChunks(out)).toThrow();
  });
});

describe('gift', () => {
  const image = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]);

  it('carries the puzzle and its picture inside a picture', () => {
    const back = unpackGift(packGift(PIXEL, gift, image));
    expect(back?.data).toEqual({ ...gift, params: { ...gift.params, rotation: false, density: undefined }, credit: undefined });
    expect([...back!.image]).toEqual([...image]);
  });

  it('is not found in an ordinary picture or a damaged one', () => {
    expect(unpackGift(PIXEL)).toBeUndefined();
    expect(unpackGift(new Uint8Array([0xff, 0xd8, 0xff]))).toBeUndefined();
    const bad = packGift(PIXEL, gift, image);
    bad[60] ^= 0xff;
    expect(unpackGift(bad)).toBeUndefined();
  });

  it('refuses unknown settings and cuts long texts', () => {
    const weird = { ...gift, params: { ...gift.params, style: 'stars' } } as unknown as GiftData;
    expect(unpackGift(packGift(PIXEL, weird, image))).toBeUndefined();
    const long = unpackGift(packGift(PIXEL, { ...gift, message: 'a'.repeat(5000), from: '  ' }, image))!;
    expect(long.data.message).toHaveLength(400);
    expect(long.data.from).toBeUndefined();
  });
});
