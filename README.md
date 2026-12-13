# Recolle

Turn your photos into jigsaw puzzles. Offline, ad-free, no account.

Recolle is a PWA (installable web app). It runs on Android and iPhone without going through an app store, and everything stays on the device. It is designed first for an **Android tablet in landscape**, and stays comfortable on a phone. The app's interface is in French, written for people who are not at ease with technology: no setup, plain words, big touch targets.

## Features

- Puzzles from your own photos: crop, pick 12 to 2000 pieces (1000 on a phone), classic or square cut.
- Procedural cutting: the same seed always gives the same puzzle.
- Snapping, groups of joined pieces, autosave, resume where you left off.
- **La boîte**, the piece tray: drag a loose piece into it to tidy the table, drag it back out, or put every loose piece away with **Tout ranger**. A column beside the table on a landscape tablet, a strip below it elsewhere.
- Tools: **Modèle** shows the picture on the board with an opacity slider, **Bords** keeps only the edge pieces in La boîte, **Tout voir** fits the whole table on screen.
- Two hands at once on a tablet: each finger on a piece drags it; two fingers on the empty table zoom.
- Optional rotation, chosen when creating a puzzle: pieces start turned and a tap turns them; a piece only snaps once upright.
- The screen stays on during a game (Wake Lock).
- Big puzzles stay smooth: pieces are cut in a background worker into a few shared textures, sized to the device's screen; pieces off screen are skipped and placed pieces are drawn as one picture. Open the app with `?debug` to see a frame counter.
- Three looks, switchable in **Apparence**: Carton (default), Labo photo and Bois peint. They share every screen; the game table changes with them, even mid-game.
- Three layouts: tablet landscape (side panel), tablet portrait and phone (bottom bar).
- Guided install: a banner offers one-tap install on Android and shows the steps on iPhone.
- Works offline once installed; fonts are bundled.

## Run locally

```bash
npm install
npm run dev       # development server
npm test          # unit tests (generator, game logic, layouts)
npm run e2e       # end-to-end tests on tablet landscape, tablet portrait and phone
npm run build     # production build in dist/
npm run preview   # serves dist/ on http://localhost:4173
```

The first `npm run e2e` needs a browser: `npx playwright install chromium`.

Add `?debug` to the URL to expose `window.recolle` (board, view and `setTheme`) in the console.

## Workflow

- Each step of the roadmap is done on its own branch and merged through a pull request.
- CI (`.github/workflows/deploy.yml`) runs the unit and end-to-end tests on every pull request.
- Only a merge into `main` deploys to GitHub Pages: https://tomgatin.github.io/Recolle/
- Commits follow Conventional Commits, one per feature, in English.

## Install on a device

Installing the app and using it offline require an **HTTPS** address, which GitHub Pages provides (Settings → Pages → Source: GitHub Actions).

Open the URL on the device:

- **Android (Chrome)**: tap **Installer Recolle** in the banner, or ⋮ menu → **Install app**;
- **iPhone / iPad (Safari)**: Share button → **Add to Home Screen**.

Once installed, the app works without a network connection.

## Code layout

| Folder | Role |
|---|---|
| `src/generator/` | Procedural cutting. Edges are Bézier curves (Draradech's method), shared by two neighbouring pieces. Also exports a puzzle's cuts as die lines. |
| `src/game/budget.ts` | Texture budget and largest piece count, from the device's screen and memory. |
| `src/game/board.ts` | Pure logic: positions, groups of joined pieces, snapping, win detection, La boîte and rotation. |
| `src/game/view.ts`, `textures.ts`, `atlas.ts`, `cutter.ts` | PixiJS (WebGL) rendering and gestures. One canvas covers the table and La boîte, so a piece moves between them in one drag; several fingers drag several pieces; pan and pinch on the empty table. Shadows and the board are drawn from the theme. Pieces are packed in texture pages (`atlas.ts`) and drawn in a worker (`cutter.worker.ts`). |
| `src/theme/` | The three themes (game look in `themes.ts`), saving and applying the chosen one, bundled fonts. Colours and fonts are CSS variables under `[data-theme]` in `src/style.css`. |
| `src/install/` | Install help banner and the rules deciding which help to show. |
| `src/image/` | Photo import (EXIF orientation), cropping, downscaling to 4096 px at most. |
| `src/storage/` | IndexedDB (Dexie): puzzles and settings. |
| `src/ui/` | Screens (home, create, game, Apparence), puzzle cards per theme, screen formats (`layout.ts`, sets `data-layout`), keeping the screen on (`wakelock.ts`). |
| `e2e/` | Playwright tests, run on the three screen formats. |

## Roadmap

- [x] Step 0: foundations (bundled fonts, guided install, end-to-end tests).
- [x] Step 1: themes and responsive layout.
- [x] Step 2: screens restyled to the mockups.
- [x] Step 3: La boîte (piece tray), Modèle / Bords / Tout voir tools, two-handed dragging, rotation.
- [x] Step 4: performance for big puzzles (texture atlas, worker).
- [ ] Step 5: online library by theme and puzzle of the day.
- [ ] Step 6: Voronoi and hexagonal cuts, sliding, swap and mystery modes.
- [ ] Step 7: image analysis, colour filter, adaptive cutting, replay, `.puzzle` gift mode.
- [ ] Step 8: accessibility and polish.
- [ ] Step 9: Android APK with Capacitor.
