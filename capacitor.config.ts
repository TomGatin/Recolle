import type { CapacitorConfig } from '@capacitor/cli';

// The Android app (APK): the same web app, built with `npm run build:native`
// into dist-native/ and wrapped in a WebView. See android/ and README.
const config: CapacitorConfig = {
  appId: 'io.github.tomgatin.recolle',
  appName: 'Recolle',
  webDir: 'dist-native',
  backgroundColor: '#C9AD86',
  android: {
    // Typed text and pictures never leave the app: no remote debugging in release.
    webContentsDebuggingEnabled: false,
  },
};

export default config;
