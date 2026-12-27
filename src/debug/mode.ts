const KEY = 'recolle-debug';

/** Turned on by the 20 taps; kept until turned off. */
export function debugSaved(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function saveDebug(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // No storage: debug mode lasts until the app is closed.
  }
}

/** Debug mode, or the app opened with ?debug (used by the end-to-end tests). */
export const debugOn = () => debugSaved() || new URLSearchParams(location.search).has('debug');

/** Returns true on the `goal`th tap in a row; a pause starts the count again. */
export function tapCounter(goal: number, maxPauseMs = 1500): (now: number) => boolean {
  let count = 0;
  let last = -Infinity;
  return (now) => {
    count = now - last > maxPauseMs ? 1 : count + 1;
    last = now;
    if (count < goal) return false;
    count = 0;
    return true;
  };
}
