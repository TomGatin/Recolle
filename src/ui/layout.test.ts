import { describe, expect, it } from 'vitest';
import { layoutFor } from './layout';

describe('layoutFor', () => {
  it('recognises a tablet in landscape and in portrait', () => {
    expect(layoutFor(1280, 800)).toBe('tablet-landscape');
    expect(layoutFor(800, 1280)).toBe('tablet-portrait');
    expect(layoutFor(1024, 600)).toBe('tablet-landscape');
  });

  it('keeps a phone a phone, even turned sideways', () => {
    expect(layoutFor(390, 844)).toBe('phone');
    expect(layoutFor(844, 390)).toBe('phone');
  });
});
