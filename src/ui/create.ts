import { type CutStyle, type DensityGrid, type GameMode, gridFor, pieceTotal } from '../generator/puzzle';
import { randomSeed } from '../generator/rng';
import { type CropRect, loadImage, prepareImage } from '../image/process';
import { detailGrid, detailMap, difficulty, samplePixels, suggestedPieces } from '../image/analyze';
import { savePuzzle } from '../storage/db';
import { $, html, type Screen } from './dom';
import { currentBudget } from '../game/budget';
import type { Credit } from '../library/catalog';
import { ICONS } from './icons';
import { stopwatch } from '../debug/log';

const RATIOS: Array<{ label: string; value: number | null }> = [
  { label: 'Photo', value: null },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:4', value: 3 / 4 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
];
/** Piece counts offered; the biggest ones only where the device can take them. */
const COUNTS = [12, 24, 48, 100, 150, 300, 500, 1000, 2000].filter((n) => n <= currentBudget().maxPieces);
const STYLES: Array<{ label: string; value: CutStyle }> = [
  { label: 'Classique', value: 'classic' },
  { label: 'Carrés', value: 'tiles' },
  { label: 'Formes libres', value: 'free' },
  { label: "Nid d'abeille", value: 'hex' },
  { label: "Selon l'image", value: 'adaptive' },
];
const SMALL: Array<{ label: string; value: DensityGrid['small'] }> = [
  { label: 'Dans les détails', value: 'detail' },
  { label: 'Dans les zones unies', value: 'flat' },
];
const LEVELS = ['très facile', 'facile', 'moyenne', 'difficile', 'très difficile'];
const MODES: Array<{ label: string; value: GameMode; hint: string }> = [
  { label: 'Puzzle', value: 'jigsaw', hint: 'Les pièces sont mélangées sur la table : assemble-les.' },
  { label: 'Mystère', value: 'mystery', hint: "Un puzzle sans modèle : l'image reste cachée sur l'accueil jusqu'au bout." },
  { label: 'Taquin', value: 'sliding', hint: "Fais glisser les pièces dans la case vide pour remettre l'image en ordre." },
  { label: 'Échange', value: 'swap', hint: "Touche deux pièces pour les échanger, jusqu'à remettre l'image en ordre." },
];
/** A taquin gets hard fast: three sizes only. */
const SLIDING_SIZES = [
  { label: 'Facile', value: 9 },
  { label: 'Moyen', value: 16 },
  { label: 'Difficile', value: 25 },
];
const SWAP_COUNTS = [12, 24, 48, 100];
const isTiles = (m: GameMode) => m === 'sliding' || m === 'swap';

export interface CreateActions {
  onBack(): void;
  onCreated(id: string): void;
}

/** A picture from the library: its title and credit go with the puzzle. */
export interface PictureOrigin {
  title?: string;
  credit: Credit;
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

export function createScreen(file: File, actions: CreateActions, origin?: PictureOrigin): Screen {
  const el = html(`
    <div class="screen create">
      <header class="top">
        <button class="icon back" aria-label="Retour">${ICONS.back}</button>
        <h1 class="display">Nouveau puzzle</h1>
      </header>
      <div class="create-body">
      <div class="crop-area"><canvas></canvas><p class="hint">Glisse la photo pour la cadrer, écarte deux doigts pour zoomer</p></div>
      <section class="opts">
        <div class="row"><span class="lbl">Jeu</span><div class="chips modes"></div></div>
        <p class="mode-hint"></p>
        <div class="row"><span class="lbl">Cadre</span><div class="chips ratios"></div></div>
        <div class="row"><span class="lbl">Zoom</span><input class="zoom" type="range" min="30" max="100" value="100" /></div>
        <div class="row"><span class="lbl">Pièces</span><div class="chips counts"></div></div>
        <p class="advice" aria-live="polite"></p>
        <div class="row cut-row"><span class="lbl">Découpe</span><div class="chips styles"></div></div>
        <div class="row small-row" hidden><span class="lbl">Petites pièces</span><div class="chips small"></div></div>
        <div class="row rot-row"><span class="lbl">Pièces tournées</span><div class="chips rot"></div></div>
        <p class="rot-hint">Si oui, touche une pièce pour la tourner.</p>
        <button class="primary go" disabled>Chargement de la photo…</button>
      </section>
      </div>
    </div>`);

  const canvas = $<HTMLCanvasElement>(el, 'canvas');
  const area = $(el, '.crop-area');
  const go = $<HTMLButtonElement>(el, '.go');
  let img: ImageBitmap | undefined;
  let ratio: number | null = null;
  let zoom = 1;
  let count = 48;
  let style: CutStyle = 'classic';
  let rotation = false;
  let mode: GameMode = 'jigsaw';
  let small: DensityGrid['small'] = 'detail';
  let analysis: { stars: number; grid: Omit<DensityGrid, 'small'> } | undefined;
  let analyseTimer: number | undefined;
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
    ctx.strokeStyle = getComputedStyle(el).getPropertyValue('--accent').trim() || '#f5c518';
    ctx.lineWidth = 3;
    ctx.strokeRect(rx, ry, rw, rh);

    window.clearTimeout(analyseTimer);
    analyseTimer = window.setTimeout(analyse, 150);

    go.disabled = false;
    if (mode === 'sliding') go.textContent = `Créer le taquin de ${cols} × ${rows} cases`;
    else {
      const total = pieceTotal({ width: c.w, height: c.h, cols, rows, style: isTiles(mode) ? 'tiles' : style });
      go.textContent = `Créer le puzzle de ${total} pièces`;
    }
  };

  /** Difficulty of the framed picture, and the piece count it suggests. */
  const analyse = () => {
    if (!img) return;
    const c = crop();
    const px = samplePixels(img, c);
    const map = detailMap(px);
    const { stars } = difficulty(map);
    analysis = { stars, grid: detailGrid(map, px.width, px.height) };
    const advice = $(el, '.advice');
    if (isTiles(mode)) {
      advice.textContent = '';
      return;
    }
    const n = suggestedPieces(stars, COUNTS);
    advice.replaceChildren();
    const starsEl = document.createElement('span');
    starsEl.className = 'stars';
    starsEl.textContent = '★'.repeat(stars) + '☆'.repeat(5 - stars);
    starsEl.setAttribute('aria-hidden', 'true');
    advice.append(starsEl, ` Image ${LEVELS[stars - 1]} à assembler : ${n} pièces conseillées.`);
  };

  chips($(el, '.ratios'), RATIOS, null, (v) => ((ratio = v), draw()));
  const countChips = () => {
    const box = $(el, '.counts');
    box.replaceChildren();
    const items =
      mode === 'sliding'
        ? SLIDING_SIZES
        : (mode === 'swap' ? SWAP_COUNTS : COUNTS).map((n) => ({ label: String(n), value: n }));
    if (!items.some((it) => it.value === count)) count = items[Math.min(1, items.length - 1)].value;
    chips(box, items, count, (v) => ((count = v), draw()));
  };
  const setMode = (m: GameMode) => {
    mode = m;
    $(el, '.mode-hint').textContent = MODES.find((x) => x.value === m)!.hint;
    for (const sel of ['.cut-row', '.rot-row', '.rot-hint']) $(el, sel).hidden = isTiles(m);
    $(el, '.small-row').hidden = isTiles(m) || style !== 'adaptive';
    countChips();
    draw();
  };
  chips($(el, '.modes'), MODES, mode, setMode);
  setMode(mode);
  chips($(el, '.styles'), STYLES, style, (v) => {
    style = v;
    $(el, '.small-row').hidden = v !== 'adaptive';
    draw();
  });
  chips($(el, '.small'), SMALL, small, (v) => (small = v));
  chips(
    $(el, '.rot'),
    [
      { label: 'Non', value: false },
      { label: 'Oui', value: true },
    ],
    rotation,
    (v) => (rotation = v),
  );
  const zoomInput = $<HTMLInputElement>(el, '.zoom');
  zoomInput.addEventListener('input', () => {
    zoom = Number(zoomInput.value) / 100;
    draw();
  });

  const setZoom = (z: number) => {
    zoom = Math.min(1, Math.max(0.3, z));
    zoomInput.value = String(Math.round(zoom * 100));
    draw();
  };

  // One finger moves the frame; two fingers zoom it, like a photo.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { d0: number; z0: number } | undefined;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y) || 1;
  };
  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Not capturable: the gesture still works.
    }
    if (pointers.size === 2) pinch = { d0: spread(), z0: zoom };
  });
  canvas.addEventListener('pointermove', (e) => {
    const last = pointers.get(e.pointerId);
    if (!last || !img) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      // Spreading the fingers zooms in, so the frame gets smaller.
      setZoom((pinch.z0 * pinch.d0) / spread());
    } else if (pointers.size === 1) {
      cx += (e.clientX - last.x) / fs;
      cy += (e.clientY - last.y) / fs;
      draw();
    }
  });
  const stop = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = undefined;
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      setZoom(zoom * Math.exp(e.deltaY * 0.0015));
    },
    { passive: false },
  );

  const ro = new ResizeObserver(() => draw());
  ro.observe(area);

  $(el, '.back').addEventListener('click', () => actions.onBack());

  go.addEventListener('click', async () => {
    if (!img) return;
    go.disabled = true;
    go.textContent = 'Préparation…';
    try {
      const { cols, rows } = grid();
      // The adaptive cut needs the detail of this exact frame.
      window.clearTimeout(analyseTimer);
      analyse();
      const lap = stopwatch('Create');
      const prepared = await prepareImage(img, crop());
      lap('picture prepared');
      const id = crypto.randomUUID();
      const now = Date.now();
      const name = file.name.replace(/\.[^.]+$/, '');
      const fromFile = name && !/^(IMG|PXL|DSC|image)[-_\d]*$/i.test(name) ? name : undefined;
      await savePuzzle({
        id,
        title: shortTitle(origin?.title) ?? fromFile ?? `Puzzle du ${new Date(now).toLocaleDateString('fr-FR')}`,
        source: origin ? 'library' : 'import',
        credit: origin?.credit,
        createdAt: now,
        updatedAt: now,
        image: prepared.image,
        thumb: prepared.thumb,
        params: {
          width: prepared.width,
          height: prepared.height,
          cols,
          rows,
          seed: randomSeed(),
          // Taquin and swap are played with square tiles, never turned.
          style: isTiles(mode) ? 'tiles' : style,
          rotation: isTiles(mode) ? false : rotation,
          mode,
          density: !isTiles(mode) && style === 'adaptive' && analysis ? { ...analysis.grid, small } : undefined,
        },
        elapsedMs: 0,
        progress: 0,
      });
      lap('puzzle saved');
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
    .catch((err) => {
      console.error('Image not readable:', err);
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

/** Library titles can be long captions: keep the first part. */
function shortTitle(t?: string): string | undefined {
  if (!t) return undefined;
  const first = t.split(/[,.(]/)[0].trim();
  return (first.length > 40 ? `${first.slice(0, 38)}…` : first) || undefined;
}
