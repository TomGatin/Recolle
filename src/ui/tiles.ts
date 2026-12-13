import { createRng, randomSeed } from '../generator/rng';
import { blankTile, isSolved as slidingSolved, placedCount as slidingPlaced, shuffleSliding, slide, type SlidingState } from '../modes/sliding';
import { isHome, isSolved as swapSolved, placedCount as swapPlaced, shuffleSwap, swapCells, type SwapState } from '../modes/swap';
import { savePuzzle, type PuzzleRecord } from '../storage/db';
import { creditLine } from './credit';
import { $, formatDuration, html, type Screen } from './dom';
import { ICONS } from './icons';
import { giftControls, giftWords } from './gift';
import { keepScreenOn } from './wakelock';
import { throwConfetti } from '../fx/confetti';
import * as sound from '../fx/sound';
import { reducedMotion } from '../game/view';
import type { PlayActions } from './play';

/**
 * Taquin and swap: the picture cut in squares laid on a grid. A taquin
 * slides tiles into the empty square; swap exchanges two tiles touched one
 * after the other. Both are plain buttons, so they also work with a keyboard.
 */
export function tilesScreen(rec: PuzzleRecord, actions: PlayActions): Screen {
  const sliding = rec.params.mode === 'sliding';
  const el = html(`
    <div class="screen play tiles-game">
      <header class="top">
        <button class="icon back" aria-label="Retour">${ICONS.back}</button>
        <h1 class="display title"></h1>
        <button class="icon info" aria-label="D'où vient l'image" hidden>${ICONS.info}</button>
        <span class="gift-slot"></span>
        <div class="stats"><span class="timer" aria-label="Temps de jeu">0:00</span><span class="progress display">0 %</span></div>
      </header>
      <div class="play-body">
        <div class="stage tiles-stage"><div class="tiles-board" role="grid"></div></div>
        <aside class="panel tiles-panel">
          <img class="tiles-model" alt="Le modèle" />
          <p class="tiles-help"></p>
          <p class="tiles-moves" aria-live="polite"></p>
        </aside>
      </div>
      <dialog class="credit-dialog">
        <h2>D'où vient l'image</h2>
        <div class="credit-body"></div>
        <form method="dialog"><button class="primary">Fermer</button></form>
      </dialog>
      <div class="win" hidden>
        <div class="win-card">
          <h2 class="display">Bravo !</h2>
          <p class="win-text"></p>
          <div class="win-gift-slot"></div>
          <div class="win-credit"></div>
          <div class="win-stats" aria-hidden="true">
            <span><b class="display win-count"></b>coups</span>
            <span><b class="display win-time"></b>de jeu</span>
          </div>
          <button class="primary replay">Rejouer, mélangé autrement</button>
          <button class="secondary home">Accueil</button>
        </div>
      </div>
    </div>`);

  const { cols, rows, seed } = rec.params;
  const n = cols * rows;
  const saved = rec.tiles && rec.tiles.tiles.length === n ? rec.tiles : undefined;
  const fresh = sliding ? shuffleSliding(cols, rows, createRng(seed)) : shuffleSwap(cols, rows, createRng(seed));
  const state: SlidingState | SwapState = { cols, rows, tiles: saved?.tiles ?? fresh.tiles, moves: saved?.moves ?? 0 };
  const solved = () => (sliding ? slidingSolved(state.tiles) : swapSolved(state));
  const placed = () => (sliding ? slidingPlaced(state) / (n - 1) : swapPlaced(state) / n);

  $(el, '.title').textContent = rec.title;
  const gift = giftControls(() => rec);
  $(el, '.gift-slot').replaceWith(gift.button);
  el.append(gift.dialog);
  const words = giftWords(rec);
  if (words) $(el, '.win-gift-slot').replaceWith(words);
  $(el, '.tiles-help').textContent = sliding
    ? 'Touche une pièce sur la ligne ou la colonne de la case vide : elle glisse dans la case vide.'
    : 'Touche une pièce, puis une autre : elles échangent leur place. Une pièce bien placée ne bouge plus.';
  const url = URL.createObjectURL(rec.image);
  $<HTMLImageElement>(el, '.tiles-model').src = url;

  if (rec.credit) {
    const info = $(el, '.info');
    info.hidden = false;
    $(el, '.credit-body').append(creditLine(rec.credit));
    $(el, '.win-credit').append(creditLine(rec.credit));
    info.addEventListener('click', () => $<HTMLDialogElement>(el, '.credit-dialog').showModal());
  }

  // ------------------------------------------------------------ time and saving

  let activeSince: number | undefined;
  const elapsed = () => rec.elapsedMs + (activeSince !== undefined ? performance.now() - activeSince : 0);
  const pause = () => {
    if (activeSince !== undefined) {
      rec.elapsedMs = elapsed();
      activeSince = undefined;
    }
  };
  const resume = () => {
    if (!rec.completedAt && activeSince === undefined && !document.hidden) activeSince = performance.now();
  };
  const save = () => {
    rec.tiles = { tiles: [...state.tiles], moves: state.moves };
    rec.progress = placed();
    rec.elapsedMs = elapsed();
    rec.updatedAt = Date.now();
    return savePuzzle(rec);
  };
  const updateStats = () => {
    $(el, '.progress').textContent = `${Math.round(placed() * 100)} %`;
    $(el, '.timer').textContent = formatDuration(elapsed());
    $(el, '.tiles-moves').textContent = state.moves === 1 ? '1 coup' : `${state.moves} coups`;
  };
  const tick = window.setInterval(updateStats, 1000);
  const onVisibility = () => {
    if (document.hidden) {
      pause();
      save();
    } else resume();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', save);
  const releaseScreen = keepScreenOn();

  // ------------------------------------------------------------ board

  const board = $(el, '.tiles-board');
  board.style.setProperty('--cols', String(cols));
  board.style.setProperty('--rows', String(rows));
  board.setAttribute('aria-label', sliding ? 'Taquin' : 'Pièces à échanger');
  const buttons: HTMLButtonElement[] = [];
  for (let t = 0; t < n; t++) {
    const b = document.createElement('button');
    b.className = 'tile';
    b.dataset.tile = String(t);
    b.style.backgroundImage = `url("${url}")`;
    b.style.backgroundPosition = `${cols > 1 ? ((t % cols) / (cols - 1)) * 100 : 0}% ${rows > 1 ? (Math.floor(t / cols) / (rows - 1)) * 100 : 0}%`;
    b.setAttribute('aria-label', `Pièce ${t + 1}`);
    if (sliding && t === blankTile(state)) b.classList.add('blank');
    buttons.push(b);
    board.append(b);
  }

  let selected: number | undefined;
  const layout = () => {
    state.tiles.forEach((t, cell) => {
      const b = buttons[t];
      b.style.left = `${((cell % cols) * 100) / cols}%`;
      b.style.top = `${(Math.floor(cell / cols) * 100) / rows}%`;
      b.dataset.cell = String(cell);
      const home = t === cell;
      b.classList.toggle('home', home && !sliding);
      b.setAttribute('aria-pressed', String(selected === cell));
    });
    const done = solved();
    board.classList.toggle('solved', done);
    buttons.forEach((b) => (b.disabled = done));
  };

  // The board keeps the picture's shape, as big as the stage allows.
  const stage = $(el, '.tiles-stage');
  const fit = () => {
    const pad = 16;
    const w = stage.clientWidth - 2 * pad;
    const h = stage.clientHeight - 2 * pad;
    const scale = Math.min(w / rec.params.width, h / rec.params.height);
    board.style.width = `${Math.max(0, rec.params.width * scale)}px`;
    board.style.height = `${Math.max(0, rec.params.height * scale)}px`;
  };
  const ro = new ResizeObserver(fit);
  ro.observe(stage);

  const showWin = () => {
    $(el, '.win-text').textContent = `Image remise en ordre en ${state.moves} coups et ${formatDuration(rec.elapsedMs)}.`;
    $(el, '.win-count').textContent = String(state.moves);
    $(el, '.win-time').textContent = formatDuration(rec.elapsedMs);
    $(el, '.win').hidden = false;
  };

  /** Tiles at their place, to notice the ones a move has just brought home. */
  const homes = () => new Set(state.tiles.flatMap((t, cell) => (t === cell ? [t] : [])));
  let wasHome = homes();

  const afterMove = () => {
    layout();
    updateStats();
    const now = homes();
    const arrived = [...now].filter((t) => !wasHome.has(t));
    wasHome = now;
    if (arrived.length) {
      sound.lock();
      if (!reducedMotion()) {
        for (const t of arrived) {
          const b = buttons[t];
          b.classList.remove('landed');
          void b.offsetWidth; // restart the animation
          b.classList.add('landed');
        }
      }
    } else sound.slide();
    if (solved()) {
      pause();
      rec.completedAt = Date.now();
      save();
      celebrate();
    } else save();
  };

  /** Confetti, a chime and a gleam on the picture, then Bravo. */
  const celebrate = () => {
    const calm = reducedMotion();
    sound.chime();
    if (!calm) {
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f5c518';
      void throwConfetti([accent, '#ffffff', '#ff8fa3', '#7cc6fe', '#a5e887', '#ffd166']);
      board.classList.add('shine');
    }
    window.setTimeout(showWin, calm ? 300 : 1800);
  };

  board.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.tile');
    if (!b || solved()) return;
    const cell = Number(b.dataset.cell);
    if (sliding) {
      if (slide(state as SlidingState, cell).length) afterMove();
      return;
    }
    const s = state as SwapState;
    if (isHome(s, cell)) return;
    if (selected === undefined || selected === cell) {
      selected = selected === cell ? undefined : cell;
      layout();
      return;
    }
    const other = selected;
    selected = undefined;
    if (swapCells(s, other, cell)) afterMove();
    else layout();
  });

  $(el, '.back').addEventListener('click', () => actions.onBack());
  $(el, '.home').addEventListener('click', () => actions.onBack());
  $(el, '.replay').addEventListener('click', async () => {
    rec.params = { ...rec.params, seed: randomSeed() };
    rec.tiles = undefined;
    rec.elapsedMs = 0;
    rec.progress = 0;
    rec.completedAt = undefined;
    rec.updatedAt = Date.now();
    await savePuzzle(rec);
    actions.onReload(rec.id);
  });

  layout();
  updateStats();
  resume();
  if (rec.completedAt) showWin();
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { recolle: { tiles: state, layout } });

  return {
    el,
    destroy: () => {
      pause();
      save();
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', save);
      releaseScreen();
      ro.disconnect();
      URL.revokeObjectURL(url);
    },
  };
}
