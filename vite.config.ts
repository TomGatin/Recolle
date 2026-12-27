/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  // Relative paths: the app also works from a subfolder (GitHub Pages).
  base: './',
  // Shown in debug mode, to know which version a device runs.
  define: {
    __VERSION__: JSON.stringify(`${process.env.GITHUB_SHA?.slice(0, 7) ?? 'local'}, ${new Date().toISOString().slice(0, 16)}Z`),
  },
  // `--mode native`: the Android app (capacitor.config.ts), built apart and
  // without the service worker, which the app does not need.
  build: { outDir: mode === 'native' ? 'dist-native' : 'dist' },
  plugins: [
    VitePWA({
      disable: mode === 'native',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Recolle',
        short_name: 'Recolle',
        description: 'Transforme tes photos en puzzles, hors ligne et sans pub.',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#C9AD86',
        theme_color: '#C9AD86',
        // Android: "Share → Recolle" from the gallery, Chrome or any app.
        share_target: {
          action: './share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          // Pictures, and the PDF of a puzzle received as a gift.
          params: { files: [{ name: 'image', accept: ['image/*', 'application/pdf', '.pdf'] }] },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Receives pictures shared from other apps (public/share-target.js).
        importScripts: ['share-target.js'],
        runtimeCaching: [
          {
            // The library catalog: fresh when online, the last copy offline.
            urlPattern: ({ url }) => url.pathname.endsWith('/catalog.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'recolle-catalog', networkTimeoutSeconds: 4 },
          },
          {
            // Library thumbnails, so browsing again is quick.
            urlPattern: ({ request, url }) =>
              request.destination === 'image' && /(^|\.)(wikimedia\.org|unsplash\.com|pexels\.com)$/.test(url.hostname),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'recolle-thumbs', expiration: { maxEntries: 400, maxAgeSeconds: 30 * 86400 } },
          },
        ],
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // French only needs the Latin subsets; skip the others to keep the install small.
        globIgnores: ['**/*-vietnamese-*.woff2', '**/*-italic.woff2'],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
}));
