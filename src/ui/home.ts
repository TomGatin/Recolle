import { deletePuzzle, listPuzzles, type PuzzleRecord } from '../storage/db';
import { currentTheme, onThemeChange } from '../theme';
import { sectionCards, type CardData } from './cards';
import { installBanner } from '../install/banner';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';
import { onLayoutChange } from './layout';

export interface HomeActions {
  onNew(file: File): void;
  onOpen(id: string): void;
  onAppearance(): void;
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
          <label class="new-btn">
            <span class="badge">${ICONS.plus}</span>
            <span><strong>Nouveau puzzle</strong><small>À partir d'une photo de ta galerie</small></span>
            <input type="file" accept="image/*" hidden />
          </label>
          <p class="empty" hidden>Choisis une photo : Recolle la découpe en puzzle, sans pub et sans internet.</p>
          <h2 class="running-title" hidden>En cours</h2>
          <ul class="grid running"></ul>
          <h2 class="done-title" hidden>Terminés</h2>
          <ul class="grid done"></ul>
        </div>
      </main>
    </div>`);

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
  const offTheme = onThemeChange(render);
  const offLayout = onLayoutChange(render);

  return {
    el,
    destroy: () => {
      banner.destroy();
      offTheme();
      offLayout();
      items.forEach((d) => URL.revokeObjectURL(d.thumb));
    },
  };
}
