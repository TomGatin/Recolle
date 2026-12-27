import { currentBudget } from '../game/budget';
import { BUILD, NATIVE } from '../native';
import { $, html } from '../ui/dom';
import { describe, logText } from './log';
import { debugSaved, saveDebug } from './mode';

declare const __VERSION__: string;

let button: HTMLElement | undefined;

/** Turns debug mode on and shows the report. */
export function startDebug(): void {
  saveDebug(true);
  addButton();
  void openPanel();
}

/** At startup: the Debug button, if debug mode was left on. */
export function showDebugButton(): void {
  if (debugSaved()) addButton();
}

function addButton() {
  if (button) return;
  button = html(`<button class="debug-btn">Debug</button>`);
  button.addEventListener('click', () => void openPanel());
  document.body.append(button);
}

async function openPanel() {
  if (document.querySelector('.debug-dialog')) return;
  const dialog = html<HTMLDialogElement>(`
    <dialog class="debug-dialog">
      <h2>Mode debug</h2>
      <pre tabindex="0">Analyse de l'appareil…</pre>
      <div class="dialog-actions">
        <button class="secondary off">Désactiver</button>
        <button class="secondary copy" disabled>Copier</button>
        <button class="primary close">Fermer</button>
      </div>
    </dialog>`);
  const pre = $(dialog, 'pre');
  const copy = $<HTMLButtonElement>(dialog, '.copy');
  dialog.addEventListener('close', () => dialog.remove());
  $(dialog, '.close').addEventListener('click', () => dialog.close());
  $(dialog, '.off').addEventListener('click', () => {
    saveDebug(false);
    button?.remove();
    button = undefined;
    dialog.close();
  });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent ?? '');
      copy.textContent = 'Copié';
    } catch {
      // Clipboard refused: select the text, to copy it by hand.
      getSelection()?.selectAllChildren(pre);
      copy.textContent = 'Texte sélectionné';
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  pre.textContent = await report();
  copy.disabled = false;
}

async function report(): Promise<string> {
  const rows: Array<[string, () => unknown]> = [
    ['Version', () => `${__VERSION__}${NATIVE ? `, APK ${BUILD}` : ''}`],
    ['Navigateur', () => navigator.userAgent],
    ['Écran', () => `${innerWidth} x ${innerHeight}, densité ${devicePixelRatio}, tactile ${navigator.maxTouchPoints}`],
    ['Installée', () => yesNo(matchMedia('(display-mode: standalone)').matches)],
    ['En ligne', () => yesNo(navigator.onLine)],
    ['Pièces max', () => currentBudget().maxPieces],
    ['WebGL', webgl],
    ['OffscreenCanvas', () => yesNo(typeof OffscreenCanvas !== 'undefined')],
    ['Image from-image', fromImage],
    ['Stockage', storage],
  ];
  const out: string[] = [];
  for (const [label, read] of rows) {
    let value: unknown;
    try {
      value = await read();
    } catch (err) {
      value = `erreur, ${describe(err).split('\n')[0]}`;
    }
    out.push(`${label} : ${value}`);
  }
  return `${out.join('\n')}\n\n--- Journal ---\n${logText() || '(vide)'}`;
}

const yesNo = (v: boolean) => (v ? 'oui' : 'non');

function webgl(): string {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!gl) return 'non';
  const text = `${gl.getParameter(gl.VERSION)}, texture max ${gl.getParameter(gl.MAX_TEXTURE_SIZE)}`;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return text;
}

/** Whether createImageBitmap knows 'from-image' (Safari 16 does not). */
async function fromImage(): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  canvas.getContext('2d')!.fillRect(0, 0, 1, 1);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok));
  (await createImageBitmap(blob!, { imageOrientation: 'from-image' })).close();
  return 'oui';
}

async function storage(): Promise<string> {
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return `${Math.round(usage / 1e6)} Mo utilisés sur ${Math.round(quota / 1e6)} Mo`;
}
