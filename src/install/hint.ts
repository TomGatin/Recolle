/** Which install help to show, if any. Pure so it can be unit-tested. */
export type InstallHint = 'none' | 'prompt' | 'ios' | 'android-manual';

export interface InstallContext {
  /** The app already runs as an installed app. */
  standalone: boolean;
  userAgent: string;
  maxTouchPoints: number;
  /** The browser fired `beforeinstallprompt`, so one tap can install. */
  canPrompt: boolean;
  /** When the user last closed the banner (ms since epoch). */
  dismissedAt?: number;
  now: number;
}

/** After closing the banner, it stays hidden this long. */
export const SNOOZE_MS = 14 * 24 * 3600 * 1000;

export function isIos(ua: string, maxTouchPoints: number): boolean {
  // iPadOS 13+ reports itself as a Mac; touch support gives it away.
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

export function installHint(c: InstallContext): InstallHint {
  if (c.standalone) return 'none';
  if (c.dismissedAt !== undefined && c.now - c.dismissedAt < SNOOZE_MS) return 'none';
  if (c.canPrompt) return 'prompt';
  if (isIos(c.userAgent, c.maxTouchPoints)) return 'ios';
  if (/Android/.test(c.userAgent)) return 'android-manual';
  // Desktop browsers without an install prompt: not our audience.
  return 'none';
}
