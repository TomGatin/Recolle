import { tracePath } from '../generator/geometry';
import { generatePuzzle } from '../generator/puzzle';
import { currentTheme, setTheme, THEME_IDS, THEMES, type Theme } from '../theme';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';
import { setSound, soundOn } from '../fx/sound';

export interface AppearanceActions {
  onBack(): void;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** One middle piece (it has tabs on every side) for the previews. */
const SAMPLE = generatePuzzle({ width: 300, height: 200, cols: 3, rows: 2, seed: 7, style: 'classic' }).pieces[1];

/** Draws a piece lying on the theme's table, with the theme's shadow. */
function drawSwatch(canvas: HTMLCanvasElement, theme: Theme) {
  const W = 300;
  const H = 200;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const look = theme.game;
  ctx.fillStyle = hex(look.table);
  ctx.fillRect(0, 0, W, H);

  const b = SAMPLE.bounds;
  const k = 1.25;
  const path = new Path2D();
  tracePath(path, SAMPLE.outline, 0, 0);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.12);
  ctx.scale(k, k);
  ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));

  // A beach-like picture: sky, sea and sand.
  const grad = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  grad.addColorStop(0, '#8fc6e8');
  grad.addColorStop(0.45, '#2f7fb3');
  grad.addColorStop(0.62, '#e8d3a2');
  grad.addColorStop(1, '#d9b97a');

  const size = 100;
  const sh = look.shadow;
  ctx.save();
  ctx.shadowColor = `${hex(sh.color)}${Math.round(sh.alpha * 255).toString(16).padStart(2, '0')}`;
  ctx.shadowBlur = sh.blur * size * k;
  ctx.shadowOffsetX = sh.dx * size * k;
  ctx.shadowOffsetY = sh.dy * size * k;
  ctx.fillStyle = grad;
  ctx.fill(path);
  ctx.restore();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.stroke(path);
}

/**
 * Lets people pick one of the three looks. The choice applies at once (the
 * screen itself changes), so they can try them before leaving.
 */
export function appearanceScreen(actions: AppearanceActions): Screen {
  const el = html(`
    <div class="screen appearance">
      <header class="top">
        <button class="icon back" aria-label="Retour">${ICONS.back}</button>
        <h1 class="display">Apparence</h1>
      </header>
      <main>
        <fieldset>
          <legend>Change l'habillage de l'app. Tes puzzles et tes réglages restent les mêmes.</legend>
        </fieldset>
        <fieldset class="sound-choice">
          <legend>Sons</legend>
          <div class="chips">
            <button class="chip" data-sound="on">Activés</button>
            <button class="chip" data-sound="off">Coupés</button>
          </div>
        </fieldset>
      </main>
    </div>`);

  const fieldset = $(el, 'fieldset:not(.sound-choice)');
  const soundChips = [...el.querySelectorAll<HTMLButtonElement>('[data-sound]')];
  const showSound = () =>
    soundChips.forEach((c) => c.setAttribute('aria-pressed', String((c.dataset.sound === 'on') === soundOn())));
  showSound();
  for (const chip of soundChips) {
    chip.addEventListener('click', async () => {
      await setSound(chip.dataset.sound === 'on');
      showSound();
    });
  }
  for (const id of THEME_IDS) {
    const t = THEMES[id];
    const option = html(`
      <label class="theme-option">
        <span class="theme-preview"><canvas aria-hidden="true"></canvas></span>
        <span class="choose">
          <span class="text"><span class="name"></span><span class="desc"></span></span>
          <input type="radio" name="theme" />
        </span>
      </label>`);
    $(option, '.name').textContent = t.name;
    $(option, '.desc').textContent = t.description;
    drawSwatch($<HTMLCanvasElement>(option, 'canvas'), t);
    const input = $<HTMLInputElement>(option, 'input');
    input.value = id;
    input.checked = currentTheme().id === id;
    input.addEventListener('change', () => input.checked && setTheme(id));
    fieldset.appendChild(option);
  }

  $(el, '.back').addEventListener('click', () => actions.onBack());
  return { el };
}
