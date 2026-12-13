import { describe, expect, it } from 'vitest';
import { installHint, SNOOZE_MS, type InstallContext } from './hint';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';

const base: InstallContext = { standalone: false, userAgent: ANDROID, maxTouchPoints: 5, canPrompt: false, now: 1e12 };

describe('installHint', () => {
  it('shows nothing once installed', () => {
    expect(installHint({ ...base, standalone: true, canPrompt: true })).toBe('none');
  });

  it('offers the one-tap install when the browser allows it', () => {
    expect(installHint({ ...base, canPrompt: true })).toBe('prompt');
  });

  it('explains the Safari steps on iPhone and iPad', () => {
    expect(installHint({ ...base, userAgent: IPHONE })).toBe('ios');
    expect(installHint({ ...base, userAgent: IPAD, maxTouchPoints: 5 })).toBe('ios');
  });

  it('does not mistake a real Mac for an iPad', () => {
    expect(installHint({ ...base, userAgent: IPAD, maxTouchPoints: 0 })).toBe('none');
  });

  it('falls back to the browser menu on Android without a prompt', () => {
    expect(installHint(base)).toBe('android-manual');
  });

  it('stays quiet on desktop', () => {
    expect(installHint({ ...base, userAgent: DESKTOP, maxTouchPoints: 0 })).toBe('none');
  });

  it('stays hidden for a while after being closed', () => {
    const dismissedAt = base.now - SNOOZE_MS / 2;
    expect(installHint({ ...base, canPrompt: true, dismissedAt })).toBe('none');
    expect(installHint({ ...base, canPrompt: true, dismissedAt: base.now - SNOOZE_MS - 1 })).toBe('prompt');
  });
});
