import { describe, expect, it } from 'vitest';
import { releaseBuild } from '../native';
import { shouldOffer } from './update';

describe('releaseBuild', () => {
  it('reads the build number of an Android release tag', () => {
    expect(releaseBuild('android-v42')).toBe(42);
  });
  it('ignores other tags', () => {
    expect(releaseBuild('v1.0')).toBe(0);
    expect(releaseBuild(undefined)).toBe(0);
  });
});

describe('shouldOffer', () => {
  it('offers a newer build', () => {
    expect(shouldOffer(10, 12, 0)).toBe(true);
  });
  it('stays quiet when up to date', () => {
    expect(shouldOffer(12, 12, 0)).toBe(false);
    expect(shouldOffer(12, 11, 0)).toBe(false);
  });
  it('stays quiet once that build was turned down, not for the next one', () => {
    expect(shouldOffer(10, 12, 12)).toBe(false);
    expect(shouldOffer(10, 13, 12)).toBe(true);
  });
  it('never offers updates to a local build', () => {
    expect(shouldOffer(0, 12, 0)).toBe(false);
  });
});
