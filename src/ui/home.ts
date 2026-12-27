import type { Catalog, DailyEntry } from '../library/catalog';
import { loadCatalog } from '../library/load';
import { dailyFor, dateKey, streak } from '../library/daily';
import { cachedUrl, keepDailyPictures } from '../library/fetch';
import { dailyId } from '../library/start';
import { deletePuzzle, getPuzzle, getSetting, listPuzzles, type PuzzleRecord } from '../storage/db';
import { currentTheme, onThemeChange } from '../theme';
import { sectionCards, type CardData } from './cards';
import { installBanner } from '../install/banner';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';
import { onLayoutChange } from './layout';
import { tapCounter } from '../debug/mode';
import { startDebug } from '../debug/panel';

export interface HomeActions {
  onNew(file: File): void;
  onOpen(id: string): void;
  onAppearance(): void;
  onLibrary(catalog: Catalog): void;
  /** Opens the puzzle of the day; reports download progress. */
  onDaily(entry: DailyEntry, onProgress: (f: number) => void): Promise<void>;
}

export function homeScreen(actions: HomeActions): Screen {
  const el = html(`
    <div class="screen home">
      <header class="top">
        <h1 class="display">Recolle</h1>
        <button class="icon appearance-btn" aria-label="Apparence">${ICONS.brush}</button>
      </header>
      <main>
        <div class="home-main">
          <section class="daily" hidden>
            <img class="daily-thumb" alt="" crossorigin="anonymous" />
            <div class="daily-text">
              <h2 class="display">Puzzle du jour</h2>
              <p class="daily-sub"></p>
              <p class="daily-credit"></p>
            </div>
            <button class="primary daily-go">Jouer</button>
          </section>
          <div class="starts">
            <label class="new-btn">
              <span class="badge">${ICONS.plus}</span>
              <span><strong>Nouveau puzzle</strong><small>À partir d'une photo de ta galerie</small></span>
              <input type="file" accept="image/*,application/pdf,.pdf" hidden />
            </label>
            <button class="new-btn library-btn" hidden>
              <span class="badge">${ICONS.library}</span>
              <span><strong>Bibliothèque</strong><small class="library-sub">Des images par thème, avec internet</small></span>
            </button>
          </div>
          <p class="empty" hidden>Choisis une photo de ta galerie : Recolle la découpe en puzzle, sans pub. Tes puzzles marchent aussi sans internet.</p>
          <h2 class="running-title" hidden>En cours</h2>
          <ul class="grid running"></ul>
          <h2 class="done-title" hidden>Terminés</h2>
          <ul class="grid done"></ul>
        </div>
      </main>
    </div>`);

  // Hidden way into debug mode, for a device without a console.
  const tap = tapCounter(20);
  $(el, '.top h1').addEventListener('click', () => {
    if (tap(performance.now())) startDebug();
  });

  $(el, '.appearance-btn').addEventListener('click', () => actions.onAppearance());

  const banner = installBanner();
  $(el, '.home-main').prepend(banner.el);

  const input = $<HTMLInputElement>(el, 'input[type=file]');
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) actions.onNew(file);
  });

  const running = $(el, '.running');
  const done = $(el, '.done');
  let items: CardData[] = [];
  const cardActions = {
    onOpen: actions.onOpen,
    onDelete: async (rec: PuzzleRecord) => {
      if (confirm(`Supprimer « ${rec.title} » ?`)) {
        await deletePuzzle(rec.id);
        load();
      }
    },
  };

  /** Builds the sections; called again when the theme or the format changes. */
  const render = () => {
    const theme = currentTheme().id;
    const cols = Number(getComputedStyle(document.documentElement).getPropertyValue('--home-cols')) || 2;
    const fillSection = (list: HTMLElement, data: CardData[], seed: number) => {
      list.dataset.variant = theme;
      list.replaceChildren(...sectionCards(theme, data, cols, seed, cardActions));
      list.hidden = data.length === 0;
    };
    fillSection(running, items.filter((d) => !d.rec.completedAt), 21);
    fillSection(done, items.filter((d) => d.rec.completedAt), 33);
    $(el, '.empty').hidden = items.length > 0;
    $(el, '.running-title').hidden = running.hidden;
    $(el, '.done-title').hidden = done.hidden;
  };

  const load = async () => {
    const puzzles = await listPuzzles();
    items.forEach((d) => URL.revokeObjectURL(d.thumb));
    items = puzzles.map((rec) => ({ rec, thumb: URL.createObjectURL(rec.thumb) }));
    render();
  };
  load();

  // Library and puzzle of the day, from the catalog published with the app.
  const daily = $(el, '.daily');
  const go = $<HTMLButtonElement>(el, '.daily-go');
  const libraryBtn = $<HTMLButtonElement>(el, '.library-btn');
  let catalog: Catalog | undefined;
  let entry: DailyEntry | undefined;
  let thumbUrl = '';
  let destroyed = false;

  const showOnline = () => {
    libraryBtn.disabled = !navigator.onLine;
    $(el, '.library-sub').textContent = navigator.onLine
      ? 'Des images par thème, avec internet'
      : 'Disponible quand tu es connecté à internet';
  };

  const showDaily = async () => {
    if (!catalog) return;
    const today = dateKey(new Date());
    entry = dailyFor(catalog, today);
    if (!entry) return;
    const [rec, done] = await Promise.all([getPuzzle(dailyId(today)), getSetting<string[]>('dailyDone', [])]);
    if (destroyed) return;
    const days = streak(done, today);
    const sub = rec?.completedAt
      ? "Fini aujourd'hui. Une nouvelle image demain !"
      : `${rec ? 'Commencé' : '100 pièces'}, une nouvelle image chaque jour`;
    $(el, '.daily-sub').textContent = days >= 2 ? `${sub}. ${days} jours de suite !` : sub;
    $(el, '.daily-credit').textContent = `Image de ${entry.credit.author}`;
    go.textContent = rec?.completedAt ? 'Revoir' : rec ? 'Continuer' : 'Jouer';
    go.disabled = false;
    if (!thumbUrl) {
      thumbUrl = await cachedUrl(entry.thumb);
      $<HTMLImageElement>(el, '.daily-thumb').src = thumbUrl;
    }
    daily.hidden = false;
  };

  go.addEventListener('click', async () => {
    if (!entry) return;
    go.disabled = true;
    try {
      await actions.onDaily(entry, (f) => (go.textContent = `${Math.round(f * 100)} %`));
    } catch {
      go.disabled = false;
      go.textContent = 'Réessayer';
      $(el, '.daily-sub').textContent = navigator.onLine
        ? "L'image n'a pas pu être téléchargée."
        : 'Il faut internet pour télécharger le puzzle de ce jour.';
    }
  });
  libraryBtn.addEventListener('click', () => catalog && actions.onLibrary(catalog));

  loadCatalog().then((c) => {
    if (!c || destroyed) return;
    catalog = c;
    libraryBtn.hidden = Object.keys(c.themes).length === 0;
    showOnline();
    showDaily();
    // Keep the next days' pictures, in the background.
    keepDailyPictures(c).catch(() => {});
  });
  window.addEventListener('online', showOnline);
  window.addEventListener('offline', showOnline);

  const offTheme = onThemeChange(render);
  const offLayout = onLayoutChange(render);

  return {
    el,
    destroy: () => {
      destroyed = true;
      banner.destroy();
      window.removeEventListener('online', showOnline);
      window.removeEventListener('offline', showOnline);
      if (thumbUrl.startsWith('blob:')) URL.revokeObjectURL(thumbUrl);
      offTheme();
      offLayout();
      items.forEach((d) => URL.revokeObjectURL(d.thumb));
    },
  };
}
