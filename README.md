# Recolle

Turn your photos into jigsaw puzzles. Offline, ad-free, no account.

Recolle is a PWA (installable web app). It runs on Android and iPhone without going through an app store, and everything stays on the phone. The app's interface is in French.

## Run locally

```bash
npm install
npm run dev       # development server
npm test          # generator and game logic tests
npm run build     # production build in dist/
npm run preview   # serves dist/ on http://localhost:4173
```

Add `?debug` to the URL to expose `window.recolle` (board and view) in the console.

## Install on a phone

Installing the app and using it offline require an **HTTPS** address. GitHub Pages is the simplest option:

1. Push the repository to GitHub.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The `.github/workflows/deploy.yml` workflow tests, builds and publishes the app on every push to `main`.
4. Open the URL on the phone:
   - **Android (Chrome)**: ⋮ menu → **Install app**;
   - **iPhone (Safari)**: Share button → **Add to Home Screen**.

Once installed, the app works without a network connection.

## Code layout

| Folder | Role |
|---|---|
| `src/generator/` | Procedural cutting. The same seed always gives the same puzzle. Edges are Bézier curves (Draradech's method), shared by two neighbouring pieces. |
| `src/game/board.ts` | Pure logic: positions, groups of joined pieces, snapping, win detection. |
| `src/game/view.ts`, `textures.ts` | PixiJS (WebGL) rendering and gestures: drag, pan, pinch to zoom. |
| `src/image/` | Photo import (EXIF orientation), cropping, downscaling to 4096 px at most. |
| `src/storage/` | Saving to IndexedDB (Dexie). |
| `src/ui/` | Screens: home, create, game. |

## Roadmap

- [x] Phase 0: PWA scaffold.
- [x] Phase 1: photo import, classic or square cut, gameplay, autosave.
- [ ] Phase 2: sorting tray, edge and colour filters, rotation, texture atlas.
- [ ] Phase 3: sliding, swap, Voronoi, hexagonal and mystery modes.
- [ ] Phase 4: adaptive cutting, difficulty score, `.puzzle` gift mode, replay, accessibility.
- [ ] Phase 5: Android APK with Capacitor.
