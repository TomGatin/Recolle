import { type CutStyle, gridFor } from '../generator/puzzle';
import { randomSeed } from '../generator/rng';
import { type CropRect, loadImage, prepareImage } from '../image/process';
import { savePuzzle } from '../storage/db';
import { $, html, type Screen } from './dom';
import { ICONS } from './icons';

const RATIOS: Array<{ label: string; value: number | null }> = [
  { label: 'Photo', value: null },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:4', value: 3 / 4 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
];
const COUNTS = [12, 24, 48, 100, 150, 300, 500, 1000];
const STYLES: Array<{ label: string; value: CutStyle }> = [
  { label: 'Classique', value: 'classic' },
  { label: 'Carrés', value: 'tiles' },
];

export interface CreateActions {
  onBack(): void;
  onCreated(id: string): void;
}

function chips<T>(container: HTMLElement, items: Array<{ label: string; value: T }>, initial: T, onPick: (v: T) => void) {
  for (const it of items) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = it.label;
    b.setAttribute('aria-pressed', String(it.value === initial));
    b.addEventListener('click', () => {
      container.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      b.setAttribute('aria-pressed', 'true');
      onPick(it.value);
    });
    container.appendChild(b);
  }
}

export function createScreen(file: File, actions: CreateActions): Screen {
  const el = html(`
    <div class="screen create">
      <header class="top">
        <button class="icon back" aria-label="Retour">${ICONS.back}</button>
        <h1 class="display">Nouveau puzzle</h1>
      </header>
      <div class="crop-area"><canvas></canvas><p class="hint">Glisse pour cadrer</p></div>
      <section class="opts">
        <div class="row"><span class="lbl">Cadre</span><div class="chips ratios"></div></div>
        <div class="row"><span class="lbl">Zoom</span><input class="zoom" type="range" min="30" max="100" value="100" /></div>
        <div class="row"><span class="lbl">Pièces</span><div class="chips counts"></div></div>
        <div class="row"><span class="lbl">Découpe</span><div class="chips styles"></div></div>
        <button class="primary go" disabled>Chargement de la photo…</button>
      </section>
    </div>`);

  const canvas = $<HTMLCanvasElement>(el, 'canvas');
  const area = $(el, '.crop-area');
  const go = $<HTMLButtonElement>(el, '.go');
  let img: ImageBitmap | undefined;
  let ratio: number | null = null;
  let zoom = 1;
  let count = 48;
  let style: CutStyle = 'classic';
  let cx = 0,
    cy = 0;
  // Scale and offset of the photo as drawn in the canvas.
  let fs = 1,
    ox = 0,
    oy = 0;

  const crop = (): CropRect => {
    const iw = img!.width,
      ih = img!.height;
    const r = ratio ?? iw / ih;
    let w = iw,
      h = iw / r;
    if (h > ih) {
      h = ih;
      w = ih * r;
    }
    w *= zoom;
    h *= zoom;
    cx = Math.min(Math.max(cx, w / 2), iw - w / 2);
    cy = Math.min(Math.max(cy, h / 2), ih - h / 2);
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  };

  const grid = () => {
    const c = crop();
    return gridFor(count, c.w / c.h);
  };

  const draw = () => {
    if (!img) return;
    const dpr = window.devicePixelRatio || 1;
    const bw = area.clientWidth,
      bh = area.clientHeight;
    canvas.width = Math.round(bw * dpr);
    canvas.height = Math.round(bh * dpr);
    canvas.style.width = `${bw}px`;
    canvas.style.height = `${bh}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fs = Math.min(bw / img.width, bh / img.height);
    ox = (bw - img.width * fs) / 2;
    oy = (bh - img.height * fs) / 2;
    ctx.clearRect(0, 0, bw, bh);
    ctx.drawImage(img, ox, oy, img.width * fs, img.height * fs);

    const c = crop();
    const rx = ox + c.x * fs,
      ry = oy + c.y * fs,
      rw = c.w * fs,
      rh = c.h * fs;
    ctx.fillStyle = 'rgba(15, 12, 25, 0.65)';
    ctx.beginPath();
    ctx.rect(0, 0, bw, bh);
    ctx.rect(rx, ry, rw, rh);
    ctx.fill('evenodd');

    // Preview of the piece grid.
    const { cols, rows } = grid();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < cols; i++) {
      ctx.moveTo(rx + (rw * i) / cols, ry);
      ctx.lineTo(rx + (rw * i) / cols, ry + rh);
    }
    for (let j = 1; j < rows; j++) {
      ctx.moveTo(rx, ry + (rh * j) / rows);
      ctx.lineTo(rx + rw, ry + (rh * j) / rows);
    }
    ctx.stroke();
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);

    go.disabled = false;
    go.textContent = `Créer le puzzle · ${cols} × ${rows} = ${cols * rows} pièces`;
  };

  chips($(el, '.ratios'), RATIOS, null, (v) => ((ratio = v), draw()));
  chips($(el, '.counts'), COUNTS.map((n) => ({ label: String(n), value: n })), count, (v) => ((count = v), draw()));
  chips($(el, '.styles'), STYLES, style, (v) => (style = v));
  const zoomInput = $<HTMLInputElement>(el, '.zoom');
  zoomInput.addEventListener('input', () => {
    zoom = Number(zoomInput.value) / 100;
    draw();
  });

  let dragFrom: { x: number; y: number } | undefined;
  canvas.addEventListener('pointerdown', (e) => {
    dragFrom = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragFrom || !img) return;
    cx += (e.clientX - dragFrom.x) / fs;
    cy += (e.clientY - dragFrom.y) / fs;
    dragFrom = { x: e.clientX, y: e.clientY };
    draw();
  });
  const stop = () => (dragFrom = undefined);
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);

  const ro = new ResizeObserver(() => draw());
  ro.observe(area);

  $(el, '.back').addEventListener('click', () => actions.onBack());

  go.addEventListener('click', async () => {
    if (!img) return;
    go.disabled = true;
    go.textContent = 'Préparation…';
    try {
      const { cols, rows } = grid();
      const prepared = await prepareImage(img, crop());
      const id = crypto.randomUUID();
      const now = Date.now();
      const name = file.name.replace(/\.[^.]+$/, '');
      await savePuzzle({
        id,
        title: name && !/^(IMG|PXL|DSC|image)[-_\d]*$/i.test(name) ? name : `Puzzle du ${new Date(now).toLocaleDateString('fr-FR')}`,
        createdAt: now,
        updatedAt: now,
        image: prepared.image,
        thumb: prepared.thumb,
        params: { width: prepared.width, height: prepared.height, cols, rows, seed: randomSeed(), style },
        elapsedMs: 0,
        progress: 0,
      });
      actions.onCreated(id);
    } catch (err) {
      console.error(err);
      go.disabled = false;
      go.textContent = 'Erreur, réessayer';
    }
  });

  loadImage(file)
    .then((bitmap) => {
      img = bitmap;
      cx = bitmap.width / 2;
      cy = bitmap.height / 2;
      draw();
    })
    .catch(() => {
      go.textContent = 'Impossible de lire cette image';
    });

  return {
    el,
    destroy: () => {
      ro.disconnect();
      img?.close();
    },
  };
}
