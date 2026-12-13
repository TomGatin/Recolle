/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative paths: the app also works from a subfolder (GitHub Pages).
  base: './',
  plugins: [
    VitePWA({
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
        background_color: '#1f1b2e',
        theme_color: '#1f1b2e',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // French only needs the Latin subsets; skip the others to keep the install small.
        globIgnores: ['**/*-vietnamese-*.woff2', '**/*-italic.woff2'],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
