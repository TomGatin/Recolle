import { applyEvent, Board, type BoardState, type ReplayLog } from '../game/board';
import { currentBudget } from '../game/budget';
import { GameView } from '../game/view';
import { generatePuzzle } from '../generator/puzzle';
import { getPuzzle, type PuzzleRecord } from '../storage/db';
import { currentTheme } from '../theme';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';

export interface ReplayActions {
  onBack(): void;
}

/** A replay lasts between 8 and 40 seconds, whatever the game's length. */
export function replayPace(events: number): number {
  const total = Math.min(40_000, Math.max(8_000, events * 120));
  return events ? total / events : 0;
}

/** The state of a board at the start of a game, ready to play the log again. */
export function startState(board: Board, log: ReplayLog): BoardState {
  return {
    pos: [...log.start.pos],
    rot: [...log.start.rot],
    tray: [...log.start.tray],
    group: board.def.pieces.map((p) => p.id),
    locked: board.def.pieces.map(() => false),
  };
}

/**
 * Watches a finished game again, sped up: each move slides the pieces to
 * where they were dropped. The film can be saved as a video, made from the
 * game's canvas.
 */
export function replayScreen(id: string, actions: ReplayActions): Screen {
  const el = html(`
    <div class="screen play replay-screen">
      <header class="top">
        <button class="icon back" aria-label="Retour">${ICONS.back}</button>
        <h1 class="display title">Revoir la partie</h1>
      </header>
      <div class="play-body">
        <div class="stage"></div>
        <div class="tray-slot replay-tray" aria-hidden="true"></div>
        <aside class="panel replay-panel">
          <div class="replay-bar"><i></i></div>
          <div class="tools">
            <button class="tool toggle">${ICONS.pause}Pause</button>
            <button class="tool restart">${ICONS.play}Au début</button>
            <button class="tool film" aria-label="Enregistrer la vidéo" hidden>${ICONS.video}Vidéo</button>
          </div>
          <p class="replay-note" aria-live="polite"></p>
        </aside>
      </div>
      <div class="loading"><div class="spinner"></div><span>Préparation…</span></div>
    </div>`);

  let view: GameView | undefined;
  let destroyed = false;
  let timer: number | undefined;
  let frame: number | undefined;
  let playing = false;
  let step = 0;
  let board: Board | undefined;
  let rec: PuzzleRecord | undefined;
  let recorder: MediaRecorder | undefined;

  const toggle = $(el, '.toggle');
  const bar = $<HTMLElement>(el, '.replay-bar i');
  const note = $(el, '.replay-note');

  const setPlaying = (on: boolean) => {
    playing = on;
    toggle.innerHTML = on ? `${ICONS.pause}Pause` : `${ICONS.play}Lecture`;
    window.clearTimeout(timer);
    if (on) next();
  };

  /** Slides the moved group to its drop spot, then drops it: one step of the film. */
  const next = () => {
    if (!board || !rec?.replay || !view || !playing) return;
    const events = rec.replay.events;
    if (step >= events.length) {
      setPlaying(false);
      recorder?.stop();
      return;
    }
    const pace = replayPace(events.length);
    const e = events[step++];
    bar.style.width = `${(step / events.length) * 100}%`;
    if (e.m === 'd') {
      const b = board;
      const v = view;
      const gid = b.groupOf(e.id);
      const fromX = b.x(e.id);
      const fromY = b.y(e.id);
      const members = [...b.membersOf(gid)];
      const t0 = performance.now();
      const glide = Math.max(60, pace * 0.8);
      const animate = () => {
        const k = Math.min(1, (performance.now() - t0) / glide);
        const ease = 1 - (1 - k) ** 3;
        b.moveGroup(gid, fromX + (e.x - fromX) * ease - b.x(e.id), fromY + (e.y - fromY) * ease - b.y(e.id));
        v.refresh(members);
        if (k < 1) frame = requestAnimationFrame(animate);
        else {
          v.refresh(applyEvent(b, e));
          timer = window.setTimeout(next, pace - glide);
        }
      };
      frame = requestAnimationFrame(animate);
    } else {
      view.refresh(applyEvent(board, e));
      timer = window.setTimeout(next, pace);
    }
  };

  const restart = async () => {
    if (!rec?.replay || !view) return;
    window.clearTimeout(timer);
    if (frame) cancelAnimationFrame(frame);
    board!.load(startState(board!, rec.replay));
    view.refresh(board!.def.pieces.map((p) => p.id));
    view.fitView();
    step = 0;
    bar.style.width = '0%';
    setPlaying(true);
  };

  toggle.addEventListener('click', () => setPlaying(!playing));
  $(el, '.restart').addEventListener('click', restart);
  $(el, '.back').addEventListener('click', () => actions.onBack());

  // Filming the canvas: a WebM video, shared or saved when the replay ends.
  const canFilm = typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  const film = $(el, '.film');
  film.addEventListener('click', () => {
    const canvas = el.querySelector<HTMLCanvasElement>('.game-canvas');
    if (!canvas || recorder) return;
    const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return;
    const chunks: Blob[] = [];
    recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      recorder = undefined;
      film.removeAttribute('disabled');
      film.setAttribute('aria-label', 'Enregistrer la vidéo');
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const file = new File(chunks, `${rec?.title ?? 'puzzle'}.${ext}`, { type: type.split(';')[0] });
      const how = await shareOrSave(file);
      note.textContent = how === 'saved' ? 'La vidéo est dans tes téléchargements.' : 'La vidéo est prête.';
    };
    film.setAttribute('disabled', '');
    film.setAttribute('aria-label', 'Enregistrement de la vidéo en cours');
    note.textContent = 'Enregistrement de la vidéo…';
    recorder.start();
    restart();
  });

  (async () => {
    rec = await getPuzzle(id);
    if (!rec?.replay || destroyed) return;
    const bitmap = await createImageBitmap(rec.image);
    board = new Board(generatePuzzle(rec.params));
    board.load(startState(board, rec.replay));
    const v = await GameView.create({
      // The table is opaque here: it covers the stage only, not the panel.
      host: $(el, '.stage'),
      regions: { table: $(el, '.stage'), tray: $(el, '.replay-tray') },
      board,
      image: bitmap,
      look: currentTheme().game,
      rotation: !!rec.params.rotation,
      budget: currentBudget(),
      callbacks: { onChange: () => {}, onComplete: () => {}, onTray: () => {} },
      watchOnly: true,
    });
    bitmap.close();
    if (destroyed) {
      v.destroy();
      return;
    }
    view = v;
    film.hidden = !canFilm;
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { recolle: { replay: board } });
    $(el, '.loading').hidden = true;
    // Pieces in La boîte are not shown: the film is about the table.
    setPlaying(true);
  })();

  return {
    el,
    destroy: () => {
      destroyed = true;
      playing = false;
      window.clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
      recorder?.stop();
      view?.destroy();
    },
  };
}

/** Offers the file to the system's share sheet, or downloads it. */
export async function shareOrSave(file: File): Promise<'shared' | 'saved' | 'cancelled'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (err) {
      // Closing the share sheet is not an error; anything else falls back to a download.
      if ((err as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return 'saved';
}
