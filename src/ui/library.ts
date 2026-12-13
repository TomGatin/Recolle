import type { Catalog, CatalogImage } from '../library/catalog';
import { downloadImage } from '../library/fetch';
import { LIBRARY_THEMES } from '../library/themes';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';

export interface LibraryActions {
  onBack(): void;
  /** A picture was downloaded: go on to the create screen with it. */
  onPick(file: File, image: CatalogImage): void;
}

/** Pictures shown at once; "Voir plus" adds as many. */
const PAGE = 24;

/** The library: pick a theme, then a picture. Needs internet. */
export function libraryScreen(catalog: Catalog, actions: LibraryActions): Screen {
  const el = html(`
    <div class="screen library">
      <header class="top">
        <button class="icon back" aria-label="Retour">${ICONS.back}</button>
        <h1 class="display">Bibliothèque</h1>
      </header>
      <div class="library-body">
        <nav class="themes" aria-label="Thèmes"></nav>
        <main>
          <p class="offline-note" hidden>Pas de connexion internet. La bibliothèque revient dès que tu es en ligne ; tes puzzles, eux, marchent toujours.</p>
          <ul class="pictures"></ul>
          <button class="secondary more" hidden>Voir plus d'images</button>
        </main>
      </div>
      <div class="download" hidden>
        <div class="download-card">
          <div class="spinner"></div>
          <p class="download-text">Téléchargement de l'image…</p>
          <button class="secondary cancel">Annuler</button>
        </div>
      </div>
    </div>`);

  const themes = LIBRARY_THEMES.filter((t) => catalog.themes[t.id]?.length);
  const nav = $(el, '.themes');
  const list = $(el, '.pictures');
  const more = $(el, '.more');
  let current = themes[0]?.id;
  let shown = 0;

  const showMore = () => {
    const images = catalog.themes[current] ?? [];
    for (const img of images.slice(shown, shown + PAGE)) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.className = 'picture';
      btn.setAttribute('aria-label', img.credit.title ?? `Image de ${img.credit.author}`);
      const pic = document.createElement('img');
      pic.crossOrigin = 'anonymous';
      pic.src = img.thumb;
      pic.alt = '';
      pic.loading = 'lazy';
      pic.decoding = 'async';
      btn.append(pic);
      btn.addEventListener('click', () => pick(img));
      li.append(btn);
      list.append(li);
    }
    shown = Math.min(images.length, shown + PAGE);
    more.hidden = shown >= images.length;
  };

  const select = (id: string) => {
    current = id;
    shown = 0;
    list.replaceChildren();
    for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === id));
    showMore();
    list.scrollIntoView?.({ block: 'start' });
  };

  for (const t of themes) {
    const b = document.createElement('button');
    b.className = 'theme-tab';
    b.dataset.id = t.id;
    b.textContent = t.label;
    b.addEventListener('click', () => select(t.id));
    nav.append(b);
  }
  more.addEventListener('click', showMore);

  // Downloading a picture, with a way out if the connection is slow.
  const overlay = $(el, '.download');
  const text = $(el, '.download-text');
  let cancelled = false;
  $(el, '.cancel').addEventListener('click', () => {
    cancelled = true;
    overlay.hidden = true;
  });
  const pick = async (img: CatalogImage) => {
    cancelled = false;
    text.textContent = "Téléchargement de l'image…";
    overlay.hidden = false;
    try {
      const file = await downloadImage(img.src, (f) => (text.textContent = `Téléchargement de l'image… ${Math.round(f * 100)} %`));
      if (!cancelled) actions.onPick(file, img);
    } catch {
      if (!cancelled) text.textContent = "L'image n'a pas pu être téléchargée. Vérifie la connexion et réessaie.";
    }
  };

  const onlineChange = () => ($(el, '.offline-note').hidden = navigator.onLine);
  window.addEventListener('online', onlineChange);
  window.addEventListener('offline', onlineChange);
  onlineChange();

  $(el, '.back').addEventListener('click', () => actions.onBack());
  if (current) select(current);

  return {
    el,
    destroy: () => {
      cancelled = true;
      window.removeEventListener('online', onlineChange);
      window.removeEventListener('offline', onlineChange);
    },
  };
}
