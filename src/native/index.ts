/// <reference types="vite/client" />
/**
 * The Android app (Capacitor) runs this same code, built with
 * `vite build --mode native`. NATIVE is a build-time constant: in the web
 * build every native branch, and the Capacitor code behind it, is removed.
 */
export const NATIVE = import.meta.env.MODE === 'native';

/** Where the web app lives; the Android app reads the library catalog from it. */
export const SITE = 'https://tomgatin.github.io/Recolle/';

/** This build's number (set by CI), compared with the latest release to offer updates. */
export const BUILD = Number(import.meta.env.VITE_BUILD ?? 0);

/** The newest APK, always at the same address. */
export const APK_URL = 'https://github.com/TomGatin/Recolle/releases/latest/download/Recolle.apk';

/** The latest release: its tag is `android-v<build>`. */
export const LATEST_RELEASE_API = 'https://api.github.com/repos/TomGatin/Recolle/releases/latest';

/** The build number of a release tag such as `android-v42`, or 0. */
export function releaseBuild(tag: unknown): number {
  const m = typeof tag === 'string' ? /^android-v(\d+)$/.exec(tag) : null;
  return m ? Number(m[1]) : 0;
}

/** Loads the Capacitor side only when it is needed (Android app only). */
export const bridge = () => import('./bridge');
