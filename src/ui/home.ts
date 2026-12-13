import { deletePuzzle, listPuzzles } from '../storage/db';
import { installBanner } from '../install/banner';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';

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

  const urls: string[] = [];
  const running = $(el, '.running');
  const done = $(el, '.done');
  const render = async () => {
    const puzzles = await listPuzzles();
    $(el, '.empty').hidden = puzzles.length > 0;
    running.replaceChildren();
    done.replaceChildren();
    for (const p of puzzles) {
      const url = URL.createObjectURL(p.thumb);
      urls.push(url);
      const li = html(`
        <li class="card">
          <button class="open"><img alt="" /><span class="title"></span><span class="meta"></span></button>
          <button class="icon del" aria-label="Supprimer">${ICONS.trash}</button>
        </li>`);
      $<HTMLImageElement>(li, 'img').src = url;
      $(li, '.title').textContent = p.title;
      $(li, '.del').setAttribute('aria-label', `Supprimer « ${p.title} »`);
      const n = p.params.cols * p.params.rows;
      $(li, '.meta').textContent = p.completedAt
        ? `${n} pièces, terminé`
        : `${n} pièces, ${Math.round(p.progress * 100)} %`;
      $(li, '.open').addEventListener('click', () => actions.onOpen(p.id));
      $(li, '.del').addEventListener('click', async () => {
        if (confirm(`Supprimer « ${p.title} » ?`)) {
          await deletePuzzle(p.id);
          render();
        }
      });
      (p.completedAt ? done : running).appendChild(li);
    }
    $(el, '.running-title').hidden = running.childElementCount === 0;
    $(el, '.done-title').hidden = done.childElementCount === 0;
  };
  render();

  return {
    el,
    destroy: () => {
      banner.destroy();
      urls.forEach((u) => URL.revokeObjectURL(u));
    },
  };
}
