import { bridge, NATIVE } from '../native';

/**
 * Keeps the screen on while a game is open, so a tablet left on the table
 * does not go to sleep between two pieces. The browser drops the lock when
 * the app is hidden, so it is asked for again on return.
 */
export function keepScreenOn(): () => void {
  if (NATIVE) {
    // Android keeps the window's "screen on" flag across pauses: set once.
    bridge().then((b) => b.keepAwake(true));
    return () => void bridge().then((b) => b.keepAwake(false));
  }
  let lock: WakeLockSentinel | undefined;
  let stopped = false;
  const request = async () => {
    if (stopped || document.hidden || !('wakeLock' in navigator)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
    } catch {
      // Refused (battery saver, unsupported): the game works the same.
    }
  };
  const onVisible = () => {
    if (!document.hidden) request();
  };
  document.addEventListener('visibilitychange', onVisible);
  request();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisible);
    lock?.release().catch(() => {});
  };
}
