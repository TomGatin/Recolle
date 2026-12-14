import { describe, expect, it } from 'vitest';
import { deviceBudget } from './budget';

describe('deviceBudget', () => {
  it('lets a tablet play 2000 pieces and a phone 1000', () => {
    expect(deviceBudget({ width: 1280, height: 800, devicePixelRatio: 2 }).maxPieces).toBe(2000);
    expect(deviceBudget({ width: 390, height: 844, devicePixelRatio: 3 }).maxPieces).toBe(1000);
  });

  it('gives more texture to bigger screens, within bounds', () => {
    const phone = deviceBudget({ width: 390, height: 844, devicePixelRatio: 1 });
    const tablet = deviceBudget({ width: 1280, height: 800, devicePixelRatio: 2 });
    expect(tablet.texturePixels).toBeGreaterThan(phone.texturePixels);
    expect(phone.texturePixels).toBe(12_000_000);
    expect(tablet.texturePixels).toBeLessThanOrEqual(32_000_000);
  });

  it('holds back on devices with little memory', () => {
    const b = deviceBudget({ width: 1280, height: 800, devicePixelRatio: 2, memoryGb: 2 });
    expect(b.maxPieces).toBe(1000);
    expect(b.texturePixels).toBe(12_000_000);
  });

  it('gives phones smaller atlas pages and fewer texture pixels', () => {
    const phone = deviceBudget({ width: 390, height: 844, devicePixelRatio: 3 });
    expect(phone.pageSide).toBe(2048);
    expect(phone.texturePixels).toBe(12_000_000);
    expect(deviceBudget({ width: 1280, height: 800, devicePixelRatio: 2 }).pageSide).toBe(4096);
  });

  it('keeps piece textures between 256 and 1024 pixels', () => {
    expect(deviceBudget({ width: 320, height: 480, devicePixelRatio: 1 }).pieceMaxPx).toBe(256);
    expect(deviceBudget({ width: 1600, height: 2560, devicePixelRatio: 2 }).pieceMaxPx).toBe(1024);
  });
});
