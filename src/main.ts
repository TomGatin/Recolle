import './theme/fonts';
import './style.css';
import './install/banner';
import { requestPersistence } from './storage/db';
import { loadTheme } from './theme';
import { appearanceScreen } from './ui/appearance';
import { createScreen } from './ui/create';
import type { Screen } from './ui/dom';
import { homeScreen } from './ui/home';
import { watchLayout } from './ui/layout';
import { playScreen } from './ui/play';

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
  show(homeScreen({ onNew: openCreate, onOpen: openPlay, onAppearance: openAppearance }));
}

function back() {
  if (history.state?.screen) history.back();
  else goHome();
}

function openCreate(file: File) {
  history.pushState({ screen: 'create' }, '');
  show(
    createScreen(file, {
      onBack: back,
      onCreated: (id) => {
        history.replaceState({ screen: 'play' }, '');
        show(playScreen(id, playActions));
      },
    }),
  );
}

const playActions = {
  onBack: back,
  onReload: (id: string) => show(playScreen(id, playActions)),
};

function openAppearance() {
  history.pushState({ screen: 'appearance' }, '');
  show(appearanceScreen({ onBack: back }));
}

function openPlay(id: string) {
  history.pushState({ screen: 'play' }, '');
  show(playScreen(id, playActions));
}

window.addEventListener('popstate', () => goHome());

history.replaceState(null, '');
watchLayout();
// The saved theme is applied before the first screen, so it never flashes.
loadTheme().finally(goHome);
requestPersistence();
