import { Board } from '../game/board';
import { GameView, reducedMotion } from '../game/view';
import { ReplayPlayer } from '../game/player';
import { PlayClock } from '../game/clock';
import { throwConfetti } from '../fx/confetti';
import { chime } from '../fx/sound';
import { generatePuzzle } from '../generator/puzzle';
import { createRng, randomSeed } from '../generator/rng';
import { getPuzzle, getSetting, savePuzzle, setSetting, type PuzzleRecord } from '../storage/db';
import { $, formatDuration, html, type Screen } from './dom';
import { currentTheme, onThemeChange, setTheme } from '../theme';
import { ICONS } from './icons';
import { giftControls, giftWords } from './gift';
import { onLayoutChange } from './layout';
import { keepScreenOn } from './wakelock';
import { creditLine } from './credit';
import { isIos } from '../install/hint';
import { NATIVE } from '../native';
import { showLoadingFailed } from './failed';
import { currentBudget } from '../game/budget';
import { colourName, palette, pieceColours, samplePixels, type Rgb } from '../image/analyze';
import { debugOn } from '../debug/mode';
import { stopwatch } from '../debug/log';

export interface PlayActions {
  onBack(): void;
  /** Reload the screen (after "Replay"). */
  onReload(id: string): void;
  /** Watch the finished game again. */
  onWatch?(id: string): void;
}

export function playScreen(id: string, actions: PlayActions): Screen {
  const el = html(`
    <div class="screen play">
      <header class="top">
        <button class="icon back" aria-label="Retour">${ICONS.back}</button>
        <h1 class="display title"></h1>
        <button class="icon info" aria-label="D'où vient l'image" hidden>${ICONS.info}</button>
        <span class="gift-slot"></span>
        <div class="stats"><span class="timer" aria-label="Temps de jeu">0:00</span><span class="progress display">0 %</span></div>
      </header>
      <div class="play-body">
        <div class="stage"></div>
        <div class="wide-tools" role="group" aria-label="Plein écran" hidden>
          <button class="icon view-lock" aria-label="Bloquer la vue" aria-pressed="false">${ICONS.lock}</button>
          <button class="icon wide-fit" aria-label="Tout voir">${ICONS.fit}</button>
          <button class="icon wide-off" aria-label="Quitter le plein écran">${ICONS.small}</button>
        </div>
        <aside class="panel">
          <div class="tray-head">
            <h2>La boîte</h2>
            <span class="tray-count"></span>
            <span class="tray-actions">
              <button class="tray-all" aria-label="Tout ranger">${ICONS.box}<span class="long">Tout ranger</span><span class="short">Ranger</span></button>
              <button class="tray-out" aria-label="Tout sortir" disabled>${ICONS.unbox}<span class="long">Tout sortir</span><span class="short">Sortir</span></button>
            </span>
          </div>
          <div class="colours" role="group" aria-label="Trier La boîte par couleur" hidden></div>
          <div class="tray-slot" aria-label="La boîte : glisse une pièce vers la table pour la sortir"></div>
          <label class="ghost-row" hidden>Opacité du modèle <input class="ghost-alpha" type="range" min="10" max="100" /></label>
          <div class="tools">
            <button class="tool ghost" aria-pressed="false">${ICONS.eye}Modèle</button>
            <button class="tool edges" aria-pressed="false">${ICONS.edges}Bords</button>
            <button class="tool fit">${ICONS.fit}Tout voir</button>
            <button class="tool view-lock" aria-label="Bloquer la vue" aria-pressed="false">${ICONS.lock}Bloquer</button>
            <button class="tool wide-on">${ICONS.full}Plein écran</button>
          </div>
        </aside>
      </div>
      <dialog class="credit-dialog">
        <h2>D'où vient l'image</h2>
        <div class="credit-body"></div>
        <form method="dialog"><button class="primary">Fermer</button></form>
      </dialog>
      <div class="loading"><div class="spinner"></div><span>Découpage des pièces…</span></div>
      <div class="celebration" hidden>
        <button class="secondary skip">Passer</button>
      </div>
      <div class="win" hidden>
        <div class="win-card">
          <h2 class="display">Bravo !</h2>
          <p class="win-text"></p>
          <div class="win-gift-slot"></div>
          <div class="win-credit"></div>
          <div class="win-stats" aria-hidden="true">
            <span><b class="display win-count"></b>pièces</span>
            <span><b class="display win-time"></b>de jeu</span>
          </div>
          <button class="primary watch" hidden>${ICONS.play}Revoir la partie</button>
          <button class="secondary replay">Rejouer, avec une nouvelle découpe</button>
          <button class="secondary home">Accueil</button>
        </div>
      </div>
    </div>`);

  let rec: PuzzleRecord | undefined;
  let stopFps = () => {};
  let board: Board | undefined;
  let view: GameView | undefined;
  let destroyed = false;
  /** Playing time; replaced by the saved one once the puzzle is loaded. */
  let clock = new PlayClock(0);
  let saveTimer: number | undefined;
  /** The end of the game is being celebrated (and maybe replayed): the board is not the saved one. */
  let celebrating = false;
  let player: ReplayPlayer | undefined;
  let confettiColours: string[] = [];

  const gift = giftControls(() => rec);
  $(el, '.gift-slot').replaceWith(gift.button);
  el.append(gift.dialog);

  const elapsed = () => clock.total();

  const pause = () => {
    if (rec && clock.running) rec.elapsedMs = clock.stop();
  };
  const resume = () => {
    if (rec && !rec.completedAt && !document.hidden) clock.start();
  };

  const updateStats = () => {
    if (!board) return;
    $(el, '.progress').textContent = `${Math.round(board.progress() * 100)} %`;
    $(el, '.timer').textContent = formatDuration(elapsed());
  };
  const tick = window.setInterval(updateStats, 1000);

  const saveNow = async () => {
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
    if (!rec || !board || celebrating) return;
    rec.state = board.state;
    rec.progress = board.progress();
    rec.elapsedMs = elapsed();
    rec.updatedAt = Date.now();
    await savePuzzle(rec);
  };
  const saveSoon = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 600);
  };

  const onVisibility = () => {
    if (document.hidden) {
      pause();
      saveNow();
    } else resume();
  };
  document.addEventListener('visibilitychange', onVisibility);
  const releaseScreen = keepScreenOn();
  const offTheme = onThemeChange((t) => view?.setLook(t.game));
  // After turning the tablet, show the whole puzzle again once the stage has its new size.
  const offLayout = onLayoutChange(() => requestAnimationFrame(() => requestAnimationFrame(() => view?.fitView())));
  window.addEventListener('pagehide', saveNow);

  const showWin = () => {
    if (!rec || !board) return;
    $(el, '.win-text').textContent = `${board.pieceCount} pièces assemblées en ${formatDuration(rec.elapsedMs)}.`;
    $(el, '.win-count').textContent = String(board.pieceCount);
    $(el, '.win-time').textContent = formatDuration(rec.elapsedMs);
    $(el, '.watch').hidden = !rec.replay?.events.length || !actions.onWatch;
    $(el, '.win').hidden = false;
  };

  const toggle = (btn: HTMLElement) => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(on));
    return on;
  };
  const ghostBtn = $(el, '.ghost');
  const ghostAlpha = $<HTMLInputElement>(el, '.ghost-alpha');
  const ghostRow = $(el, '.ghost-row');
  const showGhost = () =>
    view?.setGhost(ghostBtn.getAttribute('aria-pressed') === 'true', Number(ghostAlpha.value) / 100);
  getSetting<number>('ghostOpacity', Math.round(currentTheme().game.ghostAlpha * 100)).then((v) => {
    ghostAlpha.value = String(v);
  });
  ghostBtn.addEventListener('click', () => {
    ghostRow.hidden = !toggle(ghostBtn);
    showGhost();
  });
  /** Brings the board back to the won game and shows Bravo. */
  let wonState: Board['state'] | undefined;
  const endCelebration = () => {
    if (!celebrating) return;
    celebrating = false;
    player?.pause();
    player = undefined;
    if (board && view && wonState) {
      board.load(structuredClone(wonState));
      view.refresh(board.def.pieces.map((p) => p.id));
      view.reveal(true);
    }
    $(el, '.celebration').hidden = true;
    updateStats();
    showWin();
  };
  const pauseFor = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  /**
   * The end of a game: the picture shows whole, confetti and a chime, then the
   * game plays again sped up, then Bravo. A touch anywhere skips to Bravo.
   */
  const celebrate = async () => {
    if (!rec || !board || !view) return showWin();
    const v = view;
    const b = board;
    const calm = reducedMotion();
    wonState = structuredClone(b.state);
    celebrating = true;
    $(el, '.celebration').hidden = false;
    chime();
    const party = calm ? Promise.resolve() : throwConfetti(confettiColours);
    await v.reveal();
    // The replay starts once the streamers have come down.
    await Promise.all([pauseFor(calm ? 300 : 1400), party]);
    const log = rec.replay;
    if (celebrating && !calm && log && log.events.length > 3) {
      v.unreveal();
      const p = new ReplayPlayer(b, v, log, { min: 5_000, max: 10_000 });
      player = p;
      p.rewind();
      v.fitView();
      await new Promise<void>((done) => {
        p.onEnd = done;
        p.play();
      });
      if (!celebrating) return;
      await v.reveal();
      await pauseFor(700);
    }
    endCelebration();
  };
  $(el, '.celebration').addEventListener('click', endCelebration);

  ghostAlpha.addEventListener('input', showGhost);
  ghostAlpha.addEventListener('change', () => setSetting('ghostOpacity', Number(ghostAlpha.value)));
  const edgesBtn = $(el, '.edges');
  edgesBtn.addEventListener('click', () => view?.setEdgesOnly(toggle(edgesBtn)));
  $(el, '.tray-all').addEventListener('click', () => view?.storeAll());
  const outBtn = $<HTMLButtonElement>(el, '.tray-out');
  outBtn.addEventListener('click', () => view?.takeAllOut());

  // The view lock has a button among the tools and one in full screen.
  const lockBtns = [...el.querySelectorAll('.view-lock')];
  for (const b of lockBtns) {
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      lockBtns.forEach((x) => x.setAttribute('aria-pressed', String(on)));
      view?.setViewLocked(on);
    });
  }

  /** Full screen: only the table, without the top bar and La boîte. */
  const setWide = (on: boolean) => {
    if (el.classList.contains('wide') === on) return;
    el.classList.toggle('wide', on);
    $(el, '.wide-tools').hidden = !on;
    // Also hides the browser's bars where it can. Not on iPad, where dragging
    // a piece down would leave the browser's full screen.
    if (on && !NATIVE && !isIos(navigator.userAgent, navigator.maxTouchPoints)) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  const onFullscreen = () => {
    if (!document.fullscreenElement) setWide(false);
  };
  document.addEventListener('fullscreenchange', onFullscreen);
  $(el, '.wide-on').addEventListener('click', () => setWide(true));
  $(el, '.wide-off').addEventListener('click', () => setWide(false));
  $(el, '.wide-fit').addEventListener('click', () => view?.fitView());
  $(el, '.fit').addEventListener('click', () => view?.fitView());
  $(el, '.watch').addEventListener('click', () => rec && actions.onWatch?.(rec.id));
  $(el, '.back').addEventListener('click', () => actions.onBack());
  $(el, '.home').addEventListener('click', () => actions.onBack());
  $(el, '.replay').addEventListener('click', async () => {
    if (!rec) return;
    rec.params = { ...rec.params, seed: randomSeed() };
    rec.state = undefined;
    rec.elapsedMs = 0;
    rec.progress = 0;
    rec.completedAt = undefined;
    rec.replay = undefined;
    rec.updatedAt = Date.now();
    await savePuzzle(rec);
    actions.onReload(rec.id);
  });

  /** Colour buttons above La boîte: one touch shows only the pieces of that colour. */
  const showColours = (groups: ColourGroup[]) => {
    if (groups.length < 2) return;
    const box = $(el, '.colours');
    box.hidden = false;
    let current: number | undefined;
    groups.forEach((g, i) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.style.setProperty('--swatch', `rgb(${g.rgb.join(' ')})`);
      b.setAttribute('aria-label', `Pièces surtout ${g.name}`);
      b.title = `Pièces surtout ${g.name}`;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => {
        current = current === i ? undefined : i;
        box.querySelectorAll('.swatch').forEach((x, k) => x.setAttribute('aria-pressed', String(k === current)));
        view?.setOnlyPieces(current === undefined ? null : g.ids);
      });
      box.append(b);
    });
  };

  (async () => {
    rec = await getPuzzle(id);
    if (!rec || destroyed) return;
    clock = new PlayClock(rec.elapsedMs);
    $(el, '.title').textContent = rec.title;
    const words = giftWords(rec);
    if (words) $(el, '.win-gift-slot').replaceWith(words);
    // Mystery: no model to look at, the picture is the surprise.
    if (rec.params.mode === 'mystery') ghostBtn.hidden = true;
    if (rec.credit) {
      const credit = rec.credit;
      const info = $(el, '.info');
      info.hidden = false;
      const body = $(el, '.credit-body');
      if (credit.title) {
        const t = document.createElement('p');
        t.className = 'credit-title';
        t.textContent = credit.title;
        body.append(t);
      }
      body.append(creditLine(credit));
      $(el, '.win-credit').append(creditLine(credit));
      info.addEventListener('click', () => $<HTMLDialogElement>(el, '.credit-dialog').showModal());
    }
    const lap = stopwatch('Game');
    const bitmap = await createImageBitmap(rec.image);
    lap(`picture ${bitmap.width} x ${bitmap.height} read`);
    const def = generatePuzzle(rec.params);
    lap('shapes made');
    board = new Board(def, rec.state);
    const stage = $(el, '.stage');
    if (!rec.state) {
      const aspect = stage.clientWidth / Math.max(1, stage.clientHeight) || 1;
      const rng = createRng(rec.params.seed ^ 0x9e3779b9);
      board.scatter(rng, aspect);
      if (rec.params.rotation) board.scatterRotations(rng);
      rec.replay = { start: board.snapshot(), events: [] };
    }
    // Every move is kept, to watch the game again once it is done.
    if (rec.replay && !rec.completedAt) board.recorder = { log: rec.replay, now: elapsed };
    // Shown before La boîte is laid out, so its size already counts them.
    const groups = colourGroups(def, bitmap);
    lap('colours sorted');
    showColours(groups);
    confettiColours = confettiPalette(groups.map((g) => g.rgb));
    const label = $(el, '.loading span');
    const trayCount = $(el, '.tray-count');
    const v = await GameView.create({
      host: $(el, '.play-body'),
      regions: { table: stage, tray: $(el, '.tray-slot') },
      board,
      image: bitmap,
      look: currentTheme().game,
      rotation: !!rec.params.rotation,
      budget: currentBudget(),
      callbacks: {
        onChange: () => {
          updateStats();
          saveSoon();
        },
        onComplete: () => {
          pause();
          setWide(false);
          rec!.completedAt = Date.now();
          board!.recorder = undefined;
          // Saved before the celebration's replay moves the pieces around.
          void saveNow().then(celebrate);
          if (rec!.dailyDate) markDailyDone(rec!.dailyDate);
          updateStats();
        },
        onTray: (n) => {
          trayCount.textContent = n === 0 ? 'vide' : n === 1 ? '1 pièce' : `${n} pièces`;
          outBtn.disabled = n === 0;
        },
      },
      onLoading: (f) => (label.textContent = `Découpage des pièces… ${Math.round(f * 100)} %`),
    });
    bitmap.close();
    if (destroyed) {
      v.destroy();
      return;
    }
    view = v;
    // Test hook: debug mode (or ?debug) exposes the board and the view.
    if (debugOn()) {
      Object.assign(window, { recolle: { board, view: v, setTheme } });
      // Frame counter: renders per second while something moves.
      const fps = document.createElement('output');
      fps.className = 'fps';
      el.append(fps);
      const t = window.setInterval(() => (fps.textContent = `${v.fps()} img/s`), 500);
      stopFps = () => window.clearInterval(t);
    }
    $(el, '.loading').hidden = true;
    resume();
    updateStats();
    if (rec.completedAt) {
      void v.reveal(true);
      showWin();
    }
  })().catch((err) => {
    if (destroyed) return;
    showLoadingFailed($(el, '.loading'), err, { retry: () => actions.onReload(id), back: () => actions.onBack() });
  });

  return {
    el,
    destroy: () => {
      destroyed = true;
      document.removeEventListener('fullscreenchange', onFullscreen);
      setWide(false);
      pause();
      if (celebrating) endCelebration();
      saveNow();
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibility);
      offTheme();
      offLayout();
      releaseScreen();
      stopFps();
      window.removeEventListener('pagehide', saveNow);
      view?.destroy();
    },
  };
}

/** Remembers that the puzzle of a day was finished, for the days-in-a-row count. */
async function markDailyDone(date: string) {
  const done = await getSetting<string[]>('dailyDone', []);
  if (!done.includes(date)) await setSetting('dailyDone', [...done, date].slice(-400));
}

interface ColourGroup {
  name: string;
  rgb: Rgb;
  ids: Set<number>;
}

/** Pieces grouped by their main colour; colours with the same name go together. */
/** The picture's own colours, brightened, plus the theme's accent: festive but on topic. */
function confettiPalette(rgbs: Rgb[]): string[] {
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f5c518';
  const lift = (c: number) => Math.round(c + (255 - c) * 0.25);
  return [accent, '#ffffff', ...rgbs.map(([r, g, b]) => `rgb(${lift(r)} ${lift(g)} ${lift(b)})`)];
}

function colourGroups(def: ReturnType<typeof generatePuzzle>, bitmap: ImageBitmap): ColourGroup[] {
  try {
    const px = samplePixels(bitmap);
    const colours = palette(px, 7);
    const of = pieceColours(def, px, colours);
    const byName = new Map<string, ColourGroup>();
    const groupOf = colours.map((rgb) => {
      const name = colourName(rgb);
      if (!byName.has(name)) byName.set(name, { name, rgb, ids: new Set() });
      return byName.get(name)!;
    });
    of.forEach((c, id) => groupOf[c].ids.add(id));
    return [...byName.values()].filter((g) => g.ids.size > 0);
  } catch {
    // No OffscreenCanvas: the game works without the colour filter.
    return [];
  }
}
