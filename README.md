# Recolle

Turn your photos into jigsaw puzzles, or pick a picture from the library. Ad-free, no account, and puzzles play offline.

Recolle is a PWA (installable web app). It runs on Android and iPhone without going through an app store, and everything stays on the device. It is designed first for an **Android tablet in landscape**, and stays comfortable on a phone. The app's interface is in French, written for people who are not at ease with technology: no setup, plain words, big touch targets.

## Features

- Puzzles from your own photos: crop, pick 12 to 2000 pieces (1000 on a phone).
- Five cuts: **Classique** (jigsaw on a grid), **Carrés** (squares), **Formes libres** (irregular pieces from a relaxed Voronoi diagram, with tabs), **Nid d'abeille** (hexagons, with tabs) and **Selon l'image** (irregular pieces sized by the picture's detail: small pieces in the detailed parts, or in the plain parts).
- Picture analysis when creating a puzzle: a difficulty from 1 to 5 stars (large plain areas are hard) and a suggested piece count.
- Four games, chosen when creating a puzzle:
  - **Puzzle**: free pieces on the table.
  - **Mystère**: the same without the Modèle tool; the picture stays blurred on the home screen until the puzzle is done.
  - **Taquin**: a sliding puzzle (easy 3 × 3, medium 4 × 4, hard 5 × 5 or so, following the picture's shape). Touching a tile in the empty square's row or column slides it; the mix is always solvable.
  - **Échange**: touch two tiles to swap them; a tile in its right place stays put.
- **Bibliothèque**: pictures by theme (animals, landscapes, paintings, space…), when online. A picture is downloaded when its puzzle is created and saved with it, so the puzzle then plays offline.
- **Puzzle du jour**: one picture a day, the same for everyone, 100 pieces, with a count of days in a row. The next 7 days' pictures are kept on the device, so it works offline for a week.
- Credits: the author, site and licence of a library picture are shown in the game (ⓘ button) and on the win screen.
- **Share to Recolle** on Android (installed app): from the gallery, Chrome or any app, "Share → Recolle" opens the create screen with the picture.
- Procedural cutting: the same seed always gives the same puzzle.
- Snapping, groups of joined pieces, autosave, resume where you left off.
- **La boîte**, the piece tray: drag a loose piece into it to tidy the table, drag it back out, put every loose piece away with **Tout ranger**, or take out the pieces it shows with **Tout sortir**. A column beside the table on a landscape tablet, a strip below it elsewhere.
- Colour filter: buttons above La boîte, one per main colour of the picture, show only the pieces of that colour.
- The end of a game: the finished picture fades in over the pieces and a gleam sweeps it, two ribbon cannons fire streamers and confetti in the picture's colours and a music-box chime plays; then the game plays again sped up (5 to 10 seconds) on the table, then Bravo. **Passer**, or a touch anywhere, goes straight to Bravo. With the system's "reduce motion", only the fade remains.
- Joining pieces gives feedback: the group bounces, sparks fly, a soft wooden knock plays (brighter when a piece reaches its place). Sounds are made on the fly with Web Audio (no files) and can be turned off in Apparence.
- **Revoir la partie**: every move is recorded; after the win the game plays again sped up (8 to 40 seconds), and can be saved as a video (WebM, or MP4 on iPhone; shared with a button once ready, or downloaded).
- **Offrir**: a puzzle can be given. It leaves as a one-page **PDF**: the blurred photo with "Un puzzle pour toi" and how to open it, with the puzzle attached to the PDF as an embedded file (a tiny PNG carrying the picture and settings in private chunks), plus an optional name and message shown at the end. Messaging apps (WhatsApp, Teams) recompress pictures and would erase a hidden puzzle, but pass a PDF on untouched; Android's share sheet accepts PDFs. The person who gets it opens it with "Share → Recolle" or with "Nouveau puzzle": the puzzle starts straight away, its card stays blurred until it is done. PNG gift cards from the first version still open.
- Tools: **Modèle** shows the picture on the board with an opacity slider, **Bords** keeps only the edge pieces in La boîte, **Tout voir** fits the whole table on screen, **Bloquer** keeps the table still so only pieces move, **Plein écran** hides the top bar and La boîte.
- Two hands at once on a tablet: each finger on a piece drags it; two fingers on the empty table zoom.
- Optional rotation, chosen when creating a puzzle: pieces start turned and a tap turns them; a piece only snaps once upright.
- The screen stays on during a game (Wake Lock).
- Big puzzles stay smooth: pieces are cut in a background worker into a few shared textures, sized to the device's screen (phones get smaller pages and fewer pixels, to stay within their memory); a worker that stops answering for 20 s is replaced by cutting on the page, and a puzzle that cannot be prepared says so with "Réessayer" instead of loading forever; pieces off screen are skipped and placed pieces are drawn as one picture. Debug mode (below) shows a frame counter.
- Four looks, switchable in **Apparence**: Carton (default), Labo photo, Bois peint and Chocolat. They share every screen; the game table changes with them, even mid-game.
- Three layouts: tablet landscape (side panel), tablet portrait and phone (bottom bar).
- Guided install: a banner offers one-tap install on Android and shows the steps on iPhone.
- Works offline once installed (except the library); fonts are bundled.

## Run locally

```bash
npm install
npm run dev       # development server
npm test          # unit tests (generator, game logic, layouts)
npm run e2e       # end-to-end tests on tablet landscape, tablet portrait and phone
npm run build     # production build in dist/
npm run preview   # serves dist/ on http://localhost:4173
npm run catalog   # builds public/catalog.json for the library (needs internet)
npm run build:native  # web app for the Android app, copied into android/
```

The first `npm run e2e` needs a browser: `npx playwright install chromium`.

Zooming stops before one pixel of the picture covers more than three screen pixels (`maxZoom` in `src/game/budget.ts`), so pieces never look blocky; a piece can always fill at least a quarter of the table.

Add `?debug` to the URL to expose `window.recolle` (board, view and `setTheme`) in the console, with a frame counter in the game.

**Debug mode on a device without a console** (iPad, phone): tap the title "Recolle" on the home screen 20 times. A **Debug** button then stays on every screen, also after a restart: it shows the version, what the browser supports and the latest errors, with **Copier** to send them. **Désactiver** turns it off. The report stays on the device until it is copied, and holds no picture and no file name.

## Workflow

- Each step of the roadmap is done on its own branch and merged through a pull request.
- CI (`.github/workflows/deploy.yml`) runs the unit tests and the end-to-end tests on the landscape tablet screen on every pull request; run `npm run e2e` locally for all three screens. A merge into `main` skips the end-to-end tests (already passed on the pull request) and deploys.
- Only a merge into `main` deploys to GitHub Pages: https://tomgatin.github.io/Recolle/
- Commits follow Conventional Commits, one per feature, in English.

## Library catalog

The library and the puzzle of the day come from `public/catalog.json`, built by `scripts/build_catalog.ts` (one file per source in `scripts/sources/`). The deploy workflow runs it on every merge and every Monday, then publishes the catalog with the app. Users never need a key: the app only reads the catalog and downloads the pictures from the sites' image servers.

| Source | Needs | Used for |
|---|---|---|
| Wikimedia Commons (featured pictures, free licences) | nothing | every theme, paintings included |
| Unsplash | secret `UNSPLASH_ACCESS_KEY` | more photos per theme, and the puzzle of the day from the topics its editors pick (Nature, Travel, Animals, Wallpapers, Architecture); without the key, the puzzle of the day is picked from every theme |
| Pexels | secret `PEXELS_API_KEY` | more photos per theme (Pexels gives no new keys for now: optional) |

Secrets go in the repository's Settings → Secrets and variables → Actions. Themes and their searches are in `src/library/themes.ts`.

- Only pictures whose licence allows changes are kept (Commons: CC0, public domain, CC BY, CC BY-SA, GFDL; Unsplash and Pexels licences), and captions with unsuitable words are left out.
- Days already planned for the puzzle of the day keep their picture when the catalog is rebuilt (the script reads the published catalog first), so today's puzzle never changes during the day.
- If every source fails, the deploy goes on with the library hidden.
- Pictures are fetched up to 4000 px wide (3840 px on Wikimedia), with little compression, so zooming on a 500-piece puzzle stays sharp.
- `src/library/catalog.ts` is also run by the script in plain Node: it must not import app-only modules (CI checks that it loads).

## Install on a device

Installing the app and using it offline require an **HTTPS** address, which GitHub Pages provides (Settings → Pages → Source: GitHub Actions).

Open the URL on the device:

- **Android (Chrome)**: tap **Installer Recolle** in the banner, or ⋮ menu → **Install app**;
- **iPhone / iPad (Safari)**: Share button → **Add to Home Screen**.

Once installed, the app works without a network connection.

## Android app (APK)

The same app, wrapped with Capacitor (`capacitor.config.ts`, `android/`). It adds what the installed web app cannot do well on Android:

- **Share → Recolle** and **Open with Recolle** for photos and gift PDFs, declared by the app itself (a web app's share entries only change when Chrome refreshes it);
- real haptic feedback, full screen without the system bars, the screen kept on during a game;
- Android's share sheet for gifts and replay videos (a WebView has no Web Share).

Download, on the tablet: https://github.com/TomGatin/Recolle/releases/latest/download/Recolle.apk, then open the file. Android asks once to allow installs from the browser ("unknown sources"). The web app stays the main way to install Recolle; the APK is a bonus.

The app does not update by itself: when a newer APK is published, the home screen offers **Mettre à jour**, which downloads it.

How it is built (`.github/workflows/android.yml`):

- `npm run build:native` builds the web app with `--mode native` into `dist-native/` (no service worker; the library catalog is read from the website) and copies it into the Android project. `src/native/` holds the few native calls; in the web build they are removed.
- Pull requests build an APK (artifact of the run) to catch native errors. Each merge into `main` builds a signed APK numbered with the run number and publishes it as the latest release, tag `android-v<number>`; the five newest are kept.
- Receiving files is `SharedFilePlugin.java`; full screen is `MainActivity.java`. Launcher icons: `python3 scripts/android_icons.py`.

**Release key** (once): Android only installs an update signed with the same key, so it is made once and kept in the repository's secrets. Keep a copy of the key file and its password somewhere safe: without them, the app can no longer be updated, only uninstalled and installed again (which loses the puzzles).

```bash
keytool -genkeypair -keystore recolle-release.jks -storetype PKCS12 -alias recolle -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Recolle"
base64 -w0 recolle-release.jks | gh secret set RECOLLE_KEYSTORE_BASE64
gh secret set RECOLLE_KEYSTORE_PASSWORD
```

## Code layout

| Folder | Role |
|---|---|
| `src/generator/` | Procedural cutting. Edges are Bézier curves (Draradech's method), shared by two neighbouring pieces. Free shapes and hexagons (`cells.ts`) are the Voronoi cells (d3-delaunay) of relaxed random points or of a honeycomb, with the same tabs on long enough edges. Also exports a puzzle's cuts as die lines. |
| `src/modes/` | Pure logic of the taquin (solvable mixing, sliding) and of swap. |
| `src/image/analyze.ts` | Picture analysis on a 160 px copy: Sobel detail map, coarse detail grid for the adaptive cut, k-means palette, colour of each piece, difficulty and colour names. |
| `src/fx/` | Sounds synthesised with Web Audio (`sound.ts`) and ribbon cannons with confetti (`confetti.ts`, physics tested apart from drawing). |
| `src/game/player.ts` | Plays a recorded game again (shared by the end of a game and Revoir la partie). |
| `src/gift/` | Gifts: PNG chunks (`png.ts`), packing and checking a gift (`gift.ts`), the hand-written one-page PDF with an attachment (`pdf.ts`), drawing and opening one (`share.ts`). |
| `src/game/budget.ts` | Texture budget and largest piece count, from the device's screen and memory. |
| `src/game/board.ts` | Pure logic: positions, groups of joined pieces, snapping, win detection, La boîte and rotation; records every move for the replay (`applyEvent` plays one again). |
| `src/game/view.ts`, `textures.ts`, `atlas.ts`, `cutter.ts` | PixiJS (WebGL) rendering and gestures. One canvas covers the table and La boîte, so a piece moves between them in one drag; several fingers drag several pieces; pan and pinch on the empty table. Shadows and the board are drawn from the theme. Pieces are packed in texture pages (`atlas.ts`) and drawn in a worker (`cutter.worker.ts`). |
| `src/theme/` | The three themes (game look in `themes.ts`), saving and applying the chosen one, bundled fonts. Colours and fonts are CSS variables under `[data-theme]` in `src/style.css`. |
| `src/debug/` | Debug mode: the log of errors (`log.ts`), the 20 taps and the saved switch (`mode.ts`), the report (`panel.ts`). |
| `src/install/` | Install help banner and the rules deciding which help to show; in the Android app, the update notice. |
| `src/native/`, `android/` | The Android app: build constants and the Capacitor plugins (`bridge.ts`, loaded only in the app), and the native project. |
| `src/image/` | Photo import (EXIF orientation), cropping, downscaling to 4096 px at most. |
| `src/library/` | Library themes, catalog reading and checks, puzzle of the day (date, plan, days in a row), downloads and offline pictures. |
| `scripts/` | The catalog builder and its sources (run in CI). |
| `public/share-target.js` | Service worker part receiving pictures and gift PDFs shared from other apps. |
| `src/storage/` | IndexedDB (Dexie): puzzles (with their credit) and settings. |
| `src/ui/` | Screens (home, library, create, game, taquin and swap in `tiles.ts`, replay, Apparence), the gift dialog, puzzle cards per theme, screen formats (`layout.ts`, sets `data-layout`), keeping the screen on (`wakelock.ts`). |
| `e2e/` | Playwright tests, run on the three screen formats. |

## Roadmap

- [x] Step 0: foundations (bundled fonts, guided install, end-to-end tests).
- [x] Step 1: themes and responsive layout.
- [x] Step 2: screens restyled to the mockups.
- [x] Step 3: La boîte (piece tray), Modèle / Bords / Tout voir tools, two-handed dragging, rotation.
- [x] Step 4: performance for big puzzles (texture atlas, worker).
- [x] Step 5: online library by theme and puzzle of the day.
- [x] Step 6: free-shape and hexagonal cuts, taquin, swap and mystery modes.
- [x] Step 7: image analysis, colour filter, adaptive cutting, replay, gift mode (a PNG card instead of a `.puzzle` file).
- [x] Step 7 bis: satisfaction effects (confetti, reveal, automatic replay, joining feedback, sounds).
- [ ] Step 8: accessibility and polish (set aside: the essentials are in).
- [x] Step 9: Android APK with Capacitor.
