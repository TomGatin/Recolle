import { svgPath } from '../generator/geometry';
import { cutLines, generatePuzzle, pieceTotal } from '../generator/puzzle';
import type { PuzzleRecord } from '../storage/db';
import type { ThemeId } from '../theme';
import { $, formatDuration, html } from './dom';
import { ICONS } from './icons';

/** A saved puzzle as the home screen shows it. */
export interface CardData {
  rec: PuzzleRecord;
  /** Object URL of the thumbnail. */
  thumb: string;
}

export interface CardActions {
  onOpen(id: string): void;
  onDelete(rec: PuzzleRecord): void;
}

const pieceCount = (rec: PuzzleRecord) => pieceTotal(rec.params);

function status(rec: PuzzleRecord): string {
  return rec.completedAt ? `Fini en ${formatDuration(rec.elapsedMs)}` : `Assemblé à ${Math.round(rec.progress * 100)}\u00a0%`;
}

/** "48 pièces, assemblé à 18 %", for variants without a big count. */
function withCount(rec: PuzzleRecord): string {
  const s = status(rec);
  return `${pieceCount(rec)} pièces, ${s[0].toLowerCase()}${s.slice(1)}`;
}

/** Fills the parts every variant shares: texts, picture, progress, buttons. */
function fill(li: HTMLElement, { rec, thumb }: CardData, actions: CardActions): HTMLElement {
  li.querySelectorAll<HTMLImageElement>('img.thumb').forEach((img) => (img.src = thumb));
  li.querySelectorAll<HTMLElement>('.tile-photo').forEach((e) => (e.style.backgroundImage = `url("${thumb}")`));
  $(li, '.title').textContent = rec.title;
  // Mystery puzzles and gifts keep their picture hidden until they are done.
  li.classList.toggle('mystery', rec.params.mode === 'mystery' || rec.source === 'gift');
  li.classList.toggle('done', !!rec.completedAt);
  $(li, '.meta').textContent = status(rec);
  li.querySelectorAll<HTMLElement>('.count').forEach((e) => (e.textContent = String(pieceCount(rec))));
  const bar = li.querySelector<HTMLElement>('.bar i');
  if (bar) bar.style.width = `${Math.round(rec.progress * 100)}%`;
  li.querySelector<HTMLElement>('.bar')?.toggleAttribute('hidden', !!rec.completedAt);
  li.querySelector<HTMLElement>('.sticker')?.toggleAttribute('hidden', !rec.completedAt);
  const del = $(li, '.del');
  del.setAttribute('aria-label', `Supprimer « ${rec.title} »`);
  del.addEventListener('click', () => actions.onDelete(rec));
  $(li, '.open').addEventListener('click', () => actions.onOpen(rec.id));
  return li;
}

const DEL = `<button class="icon del" aria-label="Supprimer">${ICONS.trash}</button>`;

/** Carton and Chocolat: the lid of a puzzle box, with the piece count printed big. */
function cartonCard(data: CardData, actions: CardActions): HTMLElement {
  return fill(
    html(`
      <li class="card card-carton">
        <button class="open">
          <span class="lid"><img class="thumb" alt="" /><span class="sticker" hidden>Fini !</span></span>
          <span class="info">
            <span class="pieces"><span class="count display"></span> pièces</span>
            <span class="title"></span>
            <span class="meta"></span>
            <span class="bar"><i></i></span>
          </span>
        </button>
        ${DEL}
      </li>`),
    data,
    actions,
  );
}

/** Labo photo: a print on its mat, with crop marks and the real die line. */
function laboCard(data: CardData, actions: CardActions): HTMLElement {
  const { width: W, height: H } = data.rec.params;
  const d = cutLines(generatePuzzle(data.rec.params))
    .map((l) => svgPath(l, false))
    .join('');
  const li = html(`
    <li class="card card-labo">
      <button class="open">
        <span class="print">
          <span class="marks" aria-hidden="true"></span>
          <span class="photo" style="aspect-ratio: ${W} / ${H}">
            <img class="thumb" alt="" />
            <svg class="dieline" aria-hidden="true" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" /></svg>
          </span>
        </span>
        <span class="title"></span>
        <span class="meta"></span>
        <span class="bar"><i></i></span>
      </button>
      ${DEL}
    </li>`);
  $(li, '.dieline path').setAttribute('d', d);
  fill(li, data, actions);
  // This variant puts the count in the text.
  $(li, '.meta').textContent = withCount(data.rec);
  return li;
}

let clipSerial = 0;

/**
 * Bois peint: the cards of a section are the pieces of one wooden puzzle,
 * `cols` wide, so neighbours really interlock.
 */
function boisCards(items: CardData[], cols: number, seed: number, actions: CardActions): HTMLElement[] {
  const rows = Math.ceil(items.length / cols);
  const def = generatePuzzle({ width: cols * 100, height: rows * 100, cols, rows, seed, style: 'classic', tabSize: 0.12 });
  return items.map((data, i) => {
    const p = def.pieces[i];
    const b = p.bounds;
    const id = `bois-clip-${++clipSerial}`;
    const clip = svgPath(p.outline, true, 1 / b.w, 1 / b.h, -b.x / b.w, -b.y / b.h);
    // The tile is the piece's whole box; the card is its 100×100 cell.
    const left = b.x - p.col * 100;
    const top = b.y - p.row * 100;
    const originX = ((p.col * 100 + 50 - b.x) / b.w) * 100;
    const originY = ((p.row * 100 + 50 - b.y) / b.h) * 100;
    // Labels stay clear of the tab that may come in from the left.
    const side = p.col === 0 ? 'first' : 'next';
    const li = html(`
      <li class="card card-bois ${side}">
        <svg class="clip-defs" aria-hidden="true" width="0" height="0"><clipPath id="${id}" clipPathUnits="objectBoundingBox"><path /></clipPath></svg>
        <button class="open">
          <span class="bois-piece" style="left:${left}%;top:${top}%;width:${b.w}%;height:${b.h}%;transform-origin:${originX}% ${originY}%">
            <span class="tile-photo" style="clip-path:url(#${id})"></span>
          </span>
          <span class="label">
            <span class="title"></span>
            <span class="meta"></span>
          </span>
        </button>
        ${DEL}
      </li>`);
    $(li, 'clipPath path').setAttribute('d', clip);
    fill(li, data, actions);
    $(li, '.meta').textContent = withCount(data.rec);
    return li;
  });
}

/** The cards of one home section, in the given theme's variant. */
export function sectionCards(theme: ThemeId, items: CardData[], cols: number, seed: number, actions: CardActions): HTMLElement[] {
  if (theme === 'bois') return boisCards(items, cols, seed, actions);
  const make = theme === 'labo' ? laboCard : cartonCard;
  return items.map((d) => make(d, actions));
}
