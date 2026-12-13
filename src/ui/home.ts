import { deletePuzzle, listPuzzles } from '../storage/db';
import { installBanner } from '../install/banner';
import { $, html, type Screen } from './dom';

export interface HomeActions {
  onNew(file: File): void;
  onOpen(id: string): void;
}

export function homeScreen(actions: HomeActions): Screen {
  const el = html(`
    <div class="screen home">
      <header class="top">
        <img class="logo" src="./icon.svg" alt="" />
        <h1>Recolle</h1>
      </header>
      <main>
        <label class="new-btn">
          <span>＋ Nouveau puzzle</span>
          <small>à partir d'une photo</small>
          <input type="file" accept="image/*" hidden />
        </label>
        <p class="empty" hidden>Choisis une photo de ta galerie : Recolle la découpe en puzzle, sans pub et sans connexion.</p>
        <ul class="grid"></ul>
      </main>
    </div>`);

  const banner = installBanner();
  $(el, 'main').prepend(banner.el);

  const input = $<HTMLInputElement>(el, 'input[type=file]');
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (file) actions.onNew(file);
  });

  const urls: string[] = [];
  const grid = $(el, '.grid');
  const render = async () => {
    const puzzles = await listPuzzles();
    $(el, '.empty').hidden = puzzles.length > 0;
    grid.replaceChildren();
    for (const p of puzzles) {
      const url = URL.createObjectURL(p.thumb);
      urls.push(url);
      const li = html(`
        <li class="card">
          <button class="open"><img alt="" /><span class="title"></span><span class="meta"></span></button>
          <button class="del" aria-label="Supprimer">✕</button>
        </li>`);
      $<HTMLImageElement>(li, 'img').src = url;
      $(li, '.title').textContent = p.title;
      const n = p.params.cols * p.params.rows;
      $(li, '.meta').textContent = p.completedAt
        ? `${n} pièces · terminé ✓`
        : `${n} pièces · ${Math.round(p.progress * 100)} %`;
      $(li, '.open').addEventListener('click', () => actions.onOpen(p.id));
      $(li, '.del').addEventListener('click', async () => {
        if (confirm(`Supprimer « ${p.title} » ?`)) {
          await deletePuzzle(p.id);
          render();
        }
      });
      grid.appendChild(li);
    }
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
