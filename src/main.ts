import './debug/log';
import './theme/fonts';
import './style.css';
import './install/banner';
import { requestPersistence } from './storage/db';
import { loadTheme } from './theme';
import type { Catalog, CatalogImage, DailyEntry } from './library/catalog';
import { startDaily } from './library/start';
import { appearanceScreen } from './ui/appearance';
import { createScreen, type PictureOrigin } from './ui/create';
import { libraryScreen } from './ui/library';
import type { Screen } from './ui/dom';
import { homeScreen } from './ui/home';
import { watchLayout } from './ui/layout';
import { gameScreen } from './ui/game';
import { replayScreen } from './ui/replay';
import { looksLikePdf, openGift } from './gift/share';
import { bridge, NATIVE } from './native';
import { showDebugButton } from './debug/panel';

const root = document.getElementById('app')!;
let current: Screen | undefined;

function show(screen: Screen) {
  current?.destroy?.();
  current = screen;
  root.replaceChildren(screen.el);
}

/**
 * Simple navigation: home is the only history page; other screens push an
 * entry on top of it, so Android's back button returns home.
 */
function goHome() {
  show(
    homeScreen({
      onNew: (file) => openFile(file),
      onOpen: openPlay,
      onAppearance: openAppearance,
      onLibrary: openLibrary,
      onDaily: openDaily,
    }),
  );
}

function back() {
  if (history.state?.screen) history.back();
  else goHome();
}

function openCreate(file: File, origin?: PictureOrigin) {
  // From the library, the create screen replaces it: back returns home.
  if (history.state?.screen) history.replaceState({ screen: 'create' }, '');
  else history.pushState({ screen: 'create' }, '');
  show(
    createScreen(
      file,
      {
        onBack: back,
        onCreated: (id) => {
          history.replaceState({ screen: 'play' }, '');
          show(gameScreen(id, playActions));
        },
      },
      origin,
    ),
  );
}

/** A picture to make a puzzle of, or a gift card that already holds one. */
async function openFile(file: File) {
  const gift = await openGift(file).catch(() => undefined);
  if (gift) openPlay(gift);
  else if (await looksLikePdf(file)) alert("Ce document n'est pas un puzzle Recolle. Choisis une photo ou un puzzle reçu en cadeau.");
  else openCreate(file);
}

function openLibrary(catalog: Catalog) {
  history.pushState({ screen: 'library' }, '');
  show(
    libraryScreen(catalog, {
      onBack: back,
      onPick: (file: File, image: CatalogImage) => openCreate(file, { title: image.credit.title, credit: image.credit }),
    }),
  );
}

async function openDaily(entry: DailyEntry, onProgress: (f: number) => void) {
  const id = await startDaily(entry, onProgress);
  openPlay(id);
}

/** A picture shared to Recolle from another app (Android share sheet), kept by the service worker. */
async function takeSharedImage(): Promise<File | undefined> {
  if (!new URLSearchParams(location.search).has('shared') || !('caches' in window)) return undefined;
  history.replaceState(null, '', location.pathname);
  const cache = await caches.open('recolle-share');
  const key = new URL('./shared-image', document.baseURI).href;
  const res = await cache.match(key);
  if (!res) return undefined;
  await cache.delete(key);
  const name = decodeURIComponent(res.headers.get('x-name') || 'image.jpg');
  return new File([await res.blob()], name, { type: res.headers.get('content-type') || 'image/jpeg' });
}

const playActions = {
  onBack: back,
  onReload: (id: string) => show(gameScreen(id, playActions)),
  onWatch: (id: string) => {
    history.replaceState({ screen: 'replay' }, '');
    show(replayScreen(id, { onBack: back }));
  },
};

function openAppearance() {
  history.pushState({ screen: 'appearance' }, '');
  show(appearanceScreen({ onBack: back }));
}

function openPlay(id: string) {
  history.pushState({ screen: 'play' }, '');
  show(gameScreen(id, playActions));
}

window.addEventListener('popstate', () => goHome());

history.replaceState(null, '');
watchLayout();
showDebugButton();
/** A file shared to the Android app, or opened with it, while it was closed or open. */
async function takeNativeFile(): Promise<File | undefined> {
  const b = await bridge();
  b.onSharedFile(() => {
    b.takeSharedFile()
      .then((file) => file && openFile(file))
      .catch(() => alert("Recolle n'a pas pu lire ce fichier."));
  });
  return b.takeSharedFile();
}

// The saved theme is applied before the first screen, so it never flashes.
loadTheme()
  .finally(goHome)
  .then(NATIVE ? takeNativeFile : takeSharedImage)
  .then((file) => file && openFile(file))
  .catch(() => {});
requestPersistence();
