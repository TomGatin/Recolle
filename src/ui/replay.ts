import { bridge, NATIVE } from '../native';
import { Board } from '../game/board';
import { ReplayPlayer, startState } from '../game/player';
import { currentBudget } from '../game/budget';
import { GameView } from '../game/view';
import { generatePuzzle } from '../generator/puzzle';
import { getPuzzle, type PuzzleRecord } from '../storage/db';
import { currentTheme } from '../theme';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';
import { showLoadingFailed } from './failed';
import { debugOn } from '../debug/mode';
import { note as logNote } from '../debug/log';
import { isIos } from '../install/hint';

export interface ReplayActions {
  onBack(): void;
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
  let player: ReplayPlayer | undefined;
  let rec: PuzzleRecord | undefined;
  let recorder: MediaRecorder | undefined;
  /** A finished video, waiting for a tap to be shared. */
  let video: File | undefined;

  const toggle = $(el, '.toggle');
  const bar = $<HTMLElement>(el, '.replay-bar i');
  const note = $(el, '.replay-note');

  const showPlaying = () => {
    toggle.innerHTML = player?.isPlaying ? `${ICONS.pause}Pause` : `${ICONS.play}Lecture`;
  };
  const setPlaying = (on: boolean) => {
    if (on) player?.play();
    else player?.pause();
    showPlaying();
  };

  const restart = () => {
    if (!player || !view) return;
    player.rewind();
    view.fitView();
    setPlaying(true);
  };

  toggle.addEventListener('click', () => setPlaying(!player?.isPlaying));
  $(el, '.restart').addEventListener('click', restart);
  $(el, '.back').addEventListener('click', () => actions.onBack());

  // Filming the canvas: a video, shared or saved once the replay ends.
  const canFilm = typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  const film = $(el, '.film');
  const failed = (err: unknown) => {
    console.error('Filming failed:', err);
    recorder = undefined;
    note.textContent = "La vidéo n'a pas pu être enregistrée.";
  };
  const handOver = async (file: File) => {
    const how = await shareOrSave(file);
    // Closed without sharing: the button stays, to try again.
    if (how === 'cancelled') return;
    video = undefined;
    film.innerHTML = `${ICONS.video}Vidéo`;
    film.setAttribute('aria-label', 'Enregistrer la vidéo');
    note.textContent = how === 'saved' ? 'La vidéo est dans tes téléchargements.' : 'La vidéo est partagée.';
  };
  film.addEventListener('click', () => {
    const canvas = el.querySelector<HTMLCanvasElement>('.game-canvas');
    if (video) {
      void handOver(video);
      return;
    }
    if (!canvas || recorder) return;
    const type = videoTypes().find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) {
      note.textContent = "Cet appareil ne sait pas enregistrer de vidéo.";
      return;
    }
    const chunks: Blob[] = [];
    try {
      recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type });
    } catch (err) {
      failed(err);
      return;
    }
    recorder.onerror = (e) => console.error('Filming failed:', (e as Event & { error?: unknown }).error ?? e.type);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      recorder = undefined;
      film.removeAttribute('disabled');
      film.setAttribute('aria-label', 'Enregistrer la vidéo');
      if (destroyed) return;
      if (!chunks.length) {
        failed('The recorder gave no video');
        return;
      }
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      const file = new File(chunks, `${rec?.title ?? 'puzzle'}.${ext}`, { type: type.split(';')[0] });
      logNote(`Video: ${type}, ${Math.round(file.size / 1024)} KB`);
      // A browser only opens its share sheet on a tap, and the film ended by
      // itself: offer a button. Without a share sheet, save it straight away.
      if (!NATIVE && navigator.canShare?.({ files: [file] })) {
        video = file;
        film.innerHTML = `${ICONS.video}Partager`;
        film.setAttribute('aria-label', 'Partager la vidéo');
        note.textContent = 'La vidéo est prête : touche Partager.';
      } else void handOver(file);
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
    const board = new Board(generatePuzzle(rec.params));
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
    player = new ReplayPlayer(board, v, rec.replay);
    player.onProgress = (f) => (bar.style.width = `${f * 100}%`);
    player.onEnd = () => {
      showPlaying();
      recorder?.stop();
    };
    film.hidden = !canFilm;
    if (debugOn()) Object.assign(window, { recolle: { replay: board } });
    $(el, '.loading').hidden = true;
    // Pieces in La boîte are not shown: the film is about the table.
    setPlaying(true);
  })().catch((err) => {
    if (!destroyed) showLoadingFailed($(el, '.loading'), err, { retry: () => location.reload(), back: () => actions.onBack() });
  });

  return {
    el,
    destroy: () => {
      destroyed = true;
      player?.pause();
      recorder?.stop();
      view?.destroy();
    },
  };
}

/** Video formats to try, best first. iPhone's photo library only takes MP4, even where Safari can make WebM. */
function videoTypes(): string[] {
  const webm = ['video/webm;codecs=vp9', 'video/webm'];
  return isIos(navigator.userAgent, navigator.maxTouchPoints) ? ['video/mp4', ...webm] : [...webm, 'video/mp4'];
}

/** Offers the file to the system's share sheet, or downloads it. */
export async function shareOrSave(file: File): Promise<'shared' | 'saved' | 'cancelled'> {
  // The Android app's WebView has no Web Share: Android's own share sheet.
  if (NATIVE) return (await bridge()).shareFile(file);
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
