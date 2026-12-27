import { bridge, NATIVE } from '../native';
import { Application, BlurFilter, Container, Culler, FillGradient, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import * as sound from '../fx/sound';
import { flatten, pointInPolygon, type Cubic, type Pt } from '../generator/geometry';
import { cutLines, isEdgePiece } from '../generator/puzzle';
import { createRng } from '../generator/rng';
import type { GameLook } from '../theme/themes';
import { Board, type SnapResult } from './board';
import { maxZoom, type Budget } from './budget';
import { cutPieces } from './cutter';
import { planAtlas } from './textures';
import { note, stopwatch } from '../debug/log';

export interface GameCallbacks {
  /** The board state changed (to be saved). */
  onChange(result: SnapResult): void;
  onComplete(): void;
  /** La boîte changed: number of pieces in it. */
  onTray?(count: number): void;
}

/** The parts of the host the game draws in: the table and La boîte. */
export interface GameRegions {
  table: HTMLElement;
  tray: HTMLElement;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Drag {
  gid: number;
  /** Last pointer position, in world coordinates. */
  last: Pt;
  start: Pt;
  t0: number;
  moved: boolean;
}

/** A finger down in La boîte: it becomes a scroll or a drag once it moves. */
interface TrayPress {
  id?: number;
  start: Pt;
  last: Pt;
  mode?: 'scroll' | 'drag';
  /** Lifts the piece when the finger stays still. */
  hold?: number;
}

/** How far a finger moves before a tap becomes a gesture, in CSS pixels. */
const SLOP = 8;
/** A finger held still this long on a piece in La boîte lifts it. */
const HOLD_MS = 350;
/** La boîte only scrolls when the finger goes along it this much more than across. */
const SCROLL_BIAS = 1.8;
/** Smallest size of a slot in La boîte, in CSS pixels. */
const TRAY_CELL = 92;
/** From this many pieces, the placed ones are drawn as one cached picture. */
const CACHE_LOCKED_FROM = 200;
/** Largest side of the cached picture of placed pieces. */
const CACHE_MAX_SIDE = 4096;

const inside = (p: Pt, r: Rect) => r.w > 0 && r.h > 0 && p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h;

/**
 * Renders the puzzle with PixiJS and handles touch. One canvas covers both
 * the table and La boîte (the piece tray), so a piece can be dragged from
 * one to the other in a single gesture. Several fingers can drag several
 * pieces at once; two fingers on the empty table zoom. Renders on demand
 * (no permanent loop) to save battery.
 */
export class GameView {
  private app = new Application();
  /** Everything on the table, clipped to the table's area. */
  private tableRoot = new Container();
  private world = new Container();
  private boardLayer = new Container();
  private lockedLayer = new Container();
  /** Shadows of the free pieces, drawn as one layer so overlaps stay even. */
  private shadowLayer = new Container();
  private pieceLayer = new Container();
  /** Pieces being dragged: same transform as the world, but not clipped. */
  private floatWorld = new Container();
  private trayRoot = new Container();
  private trayContent = new Container();
  private tableMask = new Graphics();
  private trayMask = new Graphics();
  private boardShape = new Graphics();
  private shadowBlur = new BlurFilter({ strength: 0, quality: 3 });
  private ghost?: Sprite;
  /** Effects drawn over the pieces: sparkles, the finished picture and its shine. */
  private fxLayer = new Container();
  private revealSprite?: Sprite;
  private revealMask = new Graphics();
  private shine = new Graphics();
  /** Running animations, stepped once per frame while any is alive. */
  private anims = new Set<(now: number) => boolean>();
  private animating = false;
  private sprites: Sprite[] = [];
  private shadows: Sprite[] = [];
  private spriteId = new Map<unknown, number>();
  private hitPolys: Pt[][] = [];
  /** Sprite scale that shows a piece at world size. */
  private baseScale = 1;
  private pad = 0;

  private table: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private tray: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private trayScroll = 0;
  private trayCell = TRAY_CELL;
  /** La boîte scrolls sideways when it is a strip (phone), down when it is a column (landscape tablet). */
  private trayHorizontal = true;
  private trayShown: number[] = [];
  private edgesOnly = false;
  private onlyPieces: ReadonlySet<number> | null = null;

  private drags = new Map<number, Drag>();
  private trayPresses = new Map<number, TrayPress>();
  /** Fingers on the empty table (pan with one, zoom with two). */
  private tableTouches = new Map<number, Pt>();
  private pinch?: { d0: number; s0: number; anchor: Pt };
  /** The table neither pans nor zooms by touch; pieces still move. */
  private viewLocked = false;
  private renderQueued = false;
  private drawn = false;
  /** Times of the last renders, for the frame counter shown with ?debug. */
  private frames: number[] = [];
  private textureScale = 1;
  private cleanup: Array<() => void> = [];

  private constructor(
    private host: HTMLElement,
    private regions: GameRegions,
    private board: Board,
    private cb: GameCallbacks,
    private look: GameLook,
    private rotation: boolean,
    private budget: Budget,
    private watchOnly: boolean,
  ) {}

  static async create(opts: {
    host: HTMLElement;
    regions: GameRegions;
    board: Board;
    image: ImageBitmap;
    look: GameLook;
    rotation: boolean;
    budget: Budget;
    callbacks: GameCallbacks;
    onLoading?: (fraction: number) => void;
    /** Replay: no touch input, and an opaque table so the canvas can be filmed. */
    watchOnly?: boolean;
  }): Promise<GameView> {
    const view = new GameView(
      opts.host,
      opts.regions,
      opts.board,
      opts.callbacks,
      opts.look,
      opts.rotation,
      opts.budget,
      !!opts.watchOnly,
    );
    await view.init(opts.image, opts.onLoading);
    return view;
  }

  private async init(image: ImageBitmap, onLoading?: (fraction: number) => void) {
    const lap = stopwatch('View');
    await this.app.init({
      resizeTo: this.host,
      autoStart: false,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      // The table and La boîte are painted by the page underneath; a replay
      // paints its own table, so a video of the canvas shows it.
      backgroundAlpha: this.watchOnly ? 1 : 0,
      // Black when see-through: any other colour would add itself to the page's.
      background: this.watchOnly ? this.look.table : 0x000000,
    });
    this.host.appendChild(this.app.canvas);
    this.app.canvas.classList.add('game-canvas');
    this.app.canvas.style.touchAction = 'none';

    this.world.addChild(this.boardLayer, this.lockedLayer, this.shadowLayer, this.pieceLayer, this.fxLayer);
    this.tableRoot.addChild(this.world);
    this.tableRoot.mask = this.tableMask;
    this.trayRoot.addChild(this.trayContent);
    this.trayRoot.mask = this.trayMask;
    this.app.stage.addChild(this.tableMask, this.trayMask, this.tableRoot, this.trayRoot, this.floatWorld);

    const def = this.board.def;
    const { width: W, height: H } = def.params;
    this.boardLayer.addChild(this.boardShape);
    this.ghost = new Sprite(Texture.from(makeGhost(image, W, H, this.budget.pageSide)));
    this.ghost.width = W;
    this.ghost.height = H;
    this.ghost.visible = false;
    this.boardLayer.addChild(this.ghost);
    // The finished picture, faded in over the pieces at the end; it uses the ghost's texture.
    this.revealSprite = new Sprite(this.ghost.texture);
    this.revealSprite.width = W;
    this.revealSprite.height = H;
    this.revealSprite.visible = false;
    this.revealMask.rect(0, 0, W, H).fill(0xffffff);
    this.shine.mask = this.revealMask;
    this.shine.visible = false;
    this.fxLayer.addChild(this.revealSprite, this.revealMask, this.shine);

    lap('graphics ready');
    // All the pieces are cut into a few big textures (an atlas), in a worker.
    const atlas = planAtlas(def, this.budget);
    this.pad = atlas.pad;
    this.textureScale = atlas.scale;
    this.baseScale = 1 / atlas.scale;
    const pages = (await cutPieces(def, image, atlas, onLoading)).map((p) => Texture.from(p).source);
    const n = def.pieces.length;
    lap(`${n} pieces cut, ${pages.length} pages, scale ${atlas.scale.toFixed(2)}`);
    for (let i = 0; i < n; i++) {
      const at = atlas.layout.placements[i];
      const { w, h } = atlas.sizes[i];
      const texture = new Texture({ source: pages[at.page], frame: new Rectangle(at.x, at.y, w, h) });
      const sprite = new Sprite({ texture, anchor: 0.5 });
      // Pieces outside the screen are skipped when drawing.
      sprite.cullable = true;
      this.sprites.push(sprite);
      // Same texture, tinted: the piece's silhouette becomes its shadow.
      const shadow = new Sprite({ texture, anchor: 0.5 });
      shadow.cullable = true;
      shadow.scale.set(this.baseScale);
      this.shadows.push(shadow);
      this.shadowLayer.addChild(shadow);
      this.spriteId.set(sprite, i);
      this.hitPolys.push(flatten(def.pieces[i].outline, 6));
      this.home(i);
    }
    this.refreshLockedCache();
    onLoading?.(1);

    this.setLook(this.look);
    this.bindInput();
    this.measure();
    this.layoutTray();
    this.fitView();
  }

  /** Applies a theme's table, board and shadow; works mid-game. */
  setLook(look: GameLook): void {
    this.look = look;
    const def = this.board.def;
    const { width: W, height: H } = def.params;
    const size = this.pieceSize();
    const { frame, fill, line } = look.board;
    const g = this.boardShape.clear();
    if (frame) {
      const m = frame.margin * size;
      g.roundRect(-m, -m, W + 2 * m, H + 2 * m, frame.radius * size).fill({ color: frame.color });
    }
    g.rect(0, 0, W, H).fill({ color: fill });
    if (line.alpha > 0) g.stroke({ color: line.color, alpha: line.alpha, width: line.width * size });
    const { dieline, cropMarks, slots } = look.board;
    if (slots) {
      for (const p of def.pieces) traceCubics(g, p.outline);
      g.stroke({ color: slots.stroke, width: slots.width * size });
    }
    if (dieline) {
      for (const l of cutLines(def)) traceCubics(g, l, false);
      g.stroke({ color: dieline.color, alpha: dieline.alpha, width: dieline.width * size });
    }
    if (cropMarks) {
      const o = cropMarks.offset * size;
      const l = cropMarks.length * size;
      for (const [x, sx] of [[0, -1], [W, 1]]) {
        for (const [y, sy] of [[0, -1], [H, 1]]) {
          g.moveTo(x + sx * o, y).lineTo(x + sx * (o + l), y);
          g.moveTo(x, y + sy * o).lineTo(x, y + sy * (o + l));
        }
      }
      g.stroke({ color: cropMarks.color, width: 0.012 * size });
    }

    const sh = look.shadow;
    for (const s of this.shadows) s.tint = sh.color;
    this.shadowLayer.alpha = sh.alpha;
    this.shadowLayer.position.set(sh.dx * size, sh.dy * size);
    this.shadowLayer.filters = sh.blur > 0 ? [this.shadowBlur] : [];
    this.requestRender();
  }

  /** Shows the model picture on the board, at the given opacity. */
  setGhost(visible: boolean, alpha = this.look.ghostAlpha): void {
    if (this.ghost) {
      this.ghost.visible = visible;
      this.ghost.alpha = alpha;
    }
    this.requestRender();
  }

  /** "Bords": La boîte only shows the pieces of the puzzle's edge. */
  setEdgesOnly(on: boolean): void {
    this.edgesOnly = on;
    this.trayScroll = 0;
    this.layoutTray();
  }

  /** Colour filter: La boîte only shows these pieces (all of them with null). */
  setOnlyPieces(ids: ReadonlySet<number> | null): void {
    this.onlyPieces = ids;
    this.trayScroll = 0;
    this.layoutTray();
  }

  /** "Tout ranger": every loose piece on the table goes in La boîte. */
  storeAll(): void {
    const moved = this.board.storeAll(createRng(Date.now() >>> 0));
    if (moved === 0) return;
    for (const id of this.board.tray) this.home(id);
    this.layoutTray();
    this.cb.onChange({ merged: 0, locked: false });
  }

  /** "Tout sortir": the pieces shown in La boîte go back around the board. */
  takeAllOut(): void {
    const ids = [...this.trayShown];
    if (!this.board.unstoreAll(ids, createRng(Date.now() >>> 0), this.table.w / Math.max(1, this.table.h))) return;
    for (const id of ids) {
      this.sprites[id].visible = true;
      this.home(id);
    }
    this.layoutTray();
    this.fitView();
    this.cb.onChange({ merged: 0, locked: false });
  }

  /** Locks the table in place, so a finger beside a piece does not move it. */
  setViewLocked(on: boolean): void {
    this.viewLocked = on;
    this.tableTouches.clear();
    this.pinch = undefined;
  }

  /** Puts these pieces where the board says, after the board was changed from outside (replay). */
  refresh(ids: Iterable<number>): void {
    for (const id of ids) this.home(id);
    this.layoutTray();
    this.refreshLockedCache();
    this.requestRender();
  }

  /** Fits the view to the board and every piece on the table. */
  fitView(): void {
    const e = this.board.extent();
    const m = 0.04 * Math.max(e.w, e.h);
    const t = this.table;
    const s = Math.min(t.w / (e.w + 2 * m), t.h / (e.h + 2 * m));
    this.world.scale.set(s);
    this.world.position.set(t.x + t.w / 2 - (e.x + e.w / 2) * s, t.y + t.h / 2 - (e.y + e.h / 2) * s);
    this.requestRender();
  }

  // ------------------------------------------------------------ effects

  /** Steps an animation every frame until it returns false. */
  private animate(step: (now: number) => boolean) {
    this.anims.add(step);
    if (this.animating) return;
    this.animating = true;
    const tick = (now: number) => {
      for (const a of this.anims) if (!a(now)) this.anims.delete(a);
      this.requestRender();
      if (this.anims.size) requestAnimationFrame(tick);
      else this.animating = false;
    };
    requestAnimationFrame(tick);
  }

  /** A joined group bounces, and a few sparks fly from it. */
  pulse(ids: readonly number[], placed = false): void {
    if (reducedMotion() || ids.length === 0) return;
    const def = this.board.def;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of ids) {
      const b = def.pieces[id].bounds;
      x0 = Math.min(x0, this.board.x(id));
      y0 = Math.min(y0, this.board.y(id));
      x1 = Math.max(x1, this.board.x(id) + b.w);
      y1 = Math.max(y1, this.board.y(id) + b.h);
    }
    // Big groups do not bounce (it would shake the whole picture): only the sparks.
    // Each piece grows from the group's centre, so the group grows as one.
    const gx = (x0 + x1) / 2;
    const gy = (y0 + y1) / 2;
    const bounce = (ids.length <= 12 ? ids : []).map((id) => {
      const sp = this.sprites[id];
      return { sp, x: sp.x, y: sp.y };
    });
    const size = this.pieceSize();
    // Kept small: it rewards a join without covering the picture.
    const count = placed ? 10 : 7;
    const sparks = Array.from({ length: count }, (_, i) => {
      const g = new Graphics().circle(0, 0, size * 0.026).fill({ color: placed ? 0xfff2b0 : 0xffffff });
      g.blendMode = 'add';
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const r0 = Math.min(Math.min(x1 - x0, y1 - y0) * 0.3, size * 0.45);
      g.position.set((x0 + x1) / 2 + Math.cos(a) * r0, (y0 + y1) / 2 + Math.sin(a) * r0);
      this.fxLayer.addChild(g);
      return { g, dx: Math.cos(a), dy: Math.sin(a) };
    });
    const t0 = performance.now();
    const dur = 360;
    this.animate((now) => {
      const k = Math.min(1, (now - t0) / dur);
      const b = k < 0.45 ? Math.sin((k / 0.45) * Math.PI) : 0;
      const z = 1 + 0.037 * b;
      for (const { sp, x, y } of bounce) {
        // Picked up again meanwhile: the drag owns it now.
        if (sp.parent === this.floatWorld || sp.parent === this.trayContent) continue;
        sp.scale.set(this.baseScale * z);
        sp.position.set(gx + (x - gx) * z, gy + (y - gy) * z);
      }
      for (const sp of sparks) {
        sp.g.x += sp.dx * size * 0.009 * (1 - k);
        sp.g.y += sp.dy * size * 0.009 * (1 - k);
        sp.g.alpha = 1 - k;
        sp.g.scale.set(1 - 0.6 * k);
      }
      if (k < 1) return true;
      for (const sp of sparks) sp.g.destroy();
      if (placed) this.refreshLockedCache();
      return false;
    });
  }

  /**
   * The finished picture fades in over the pieces, hiding the cuts, then a
   * beam of light sweeps across it. Resolves once it is done.
   */
  reveal(instant = false): Promise<void> {
    const pic = this.revealSprite;
    if (!pic) return Promise.resolve();
    if (instant) {
      pic.visible = true;
      pic.alpha = 1;
      this.shine.visible = false;
      this.requestRender();
      return Promise.resolve();
    }
    const { width: W, height: H } = this.board.def.params;
    pic.visible = true;
    pic.alpha = 0;
    const calm = reducedMotion();
    const fade = calm ? 400 : 700;
    const sweep = calm ? 0 : 900;
    const band = Math.max(W, H) * 0.25;
    const gradient = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 1, y: 0 },
      colorStops: [
        { offset: 0, color: 'rgba(255,255,255,0)' },
        { offset: 0.5, color: 'rgba(255,255,255,0.55)' },
        { offset: 1, color: 'rgba(255,255,255,0)' },
      ],
    });
    this.shine.clear().rect(-band / 2, -H - W, band, (H + W) * 2).fill(gradient);
    this.shine.rotation = 0.5;
    this.shine.blendMode = 'add';
    const t0 = performance.now();
    return new Promise((done) => {
      this.animate((now) => {
        const t = now - t0;
        pic.alpha = Math.min(1, t / fade);
        if (sweep && t > fade * 0.6) {
          const k = Math.min(1, (t - fade * 0.6) / sweep);
          this.shine.visible = k < 1;
          this.shine.position.set(-band + (W + 2 * band) * k, H / 2);
        }
        if (t < (sweep ? fade * 0.6 + sweep : fade)) return true;
        this.shine.visible = false;
        done();
        return false;
      });
    });
  }

  /** Back to the pieces (before a replay). */
  unreveal(): void {
    if (this.revealSprite) this.revealSprite.visible = false;
    this.shine.visible = false;
    this.requestRender();
  }

  /** The game board's rectangle on the screen, for effects drawn by the page. */
  boardOnScreen(): DOMRect {
    const r = this.app.canvas.getBoundingClientRect();
    const s = this.world.scale.x;
    const { width: W, height: H } = this.board.def.params;
    return new DOMRect(r.left + this.world.x, r.top + this.world.y, W * s, H * s);
  }

  destroy(): void {
    this.anims.clear();
    for (const press of this.trayPresses.values()) window.clearTimeout(press.hold);
    for (const off of this.cleanup) off();
    this.app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
  }

  // ------------------------------------------------------------ layout

  private largest?: number;
  private largestPiece() {
    this.largest ??= Math.max(...this.board.def.pieces.map((p) => Math.max(p.bounds.w, p.bounds.h)));
    return this.largest;
  }

  private pieceSize() {
    const def = this.board.def;
    return Math.min(def.pieceWidth, def.pieceHeight);
  }

  /** Reads where the table and La boîte are on screen. */
  private measure() {
    const origin = this.app.canvas.getBoundingClientRect();
    const rel = (el: HTMLElement): Rect => {
      const r = el.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    };
    this.table = rel(this.regions.table);
    this.tray = rel(this.regions.tray);
    this.tableMask.clear().rect(this.table.x, this.table.y, this.table.w, this.table.h).fill(0xffffff);
    // Full screen: La boîte is not on screen, and keeps its cell size meanwhile.
    this.trayRoot.visible = this.tray.w > 0 && this.tray.h > 0;
    if (!this.trayRoot.visible) return;
    this.trayMask.clear().rect(this.tray.x, this.tray.y, this.tray.w, this.tray.h).fill(0xffffff);
    this.trayHorizontal = this.tray.w >= this.tray.h;
    const across = this.trayHorizontal ? this.tray.h : this.tray.w;
    const lanes = Math.max(1, Math.floor(across / TRAY_CELL));
    this.trayCell = across / lanes;
  }

  /** Puts a piece's sprite where it belongs: La boîte, the board or the table. */
  private home(id: number) {
    const sprite = this.sprites[id];
    const shadow = this.shadows[id];
    if (this.board.inTray(id)) {
      this.trayContent.addChild(sprite);
      shadow.visible = false;
    } else {
      const locked = this.board.isLocked(id);
      (locked ? this.lockedLayer : this.pieceLayer).addChild(sprite);
      // Placed pieces may be cached as one picture: they must all be drawn into it.
      sprite.cullable = !locked;
      sprite.scale.set(this.baseScale);
      shadow.visible = !this.board.isLocked(id);
      this.placeSprite(id);
    }
  }

  private placeSprite(id: number) {
    const b = this.board.def.pieces[id].bounds;
    const x = this.board.x(id) + b.w / 2;
    const y = this.board.y(id) + b.h / 2;
    const r = (this.board.rot(id) * Math.PI) / 2;
    this.sprites[id].position.set(x, y);
    this.sprites[id].rotation = r;
    this.shadows[id].position.set(x, y);
    this.shadows[id].rotation = r;
  }

  /** Slot of the i-th shown piece in La boîte, in the tray's own coordinates. */
  private traySlot(i: number): Pt {
    const lanes = Math.max(1, Math.round((this.trayHorizontal ? this.tray.h : this.tray.w) / this.trayCell));
    const along = Math.floor(i / lanes);
    const lane = i % lanes;
    const c = this.trayCell;
    return this.trayHorizontal
      ? { x: along * c + c / 2, y: lane * c + c / 2 }
      : { x: lane * c + c / 2, y: along * c + c / 2 };
  }

  private trayLength() {
    const lanes = Math.max(1, Math.round((this.trayHorizontal ? this.tray.h : this.tray.w) / this.trayCell));
    return Math.ceil(this.trayShown.length / lanes) * this.trayCell;
  }

  private clampTrayScroll() {
    const view = this.trayHorizontal ? this.tray.w : this.tray.h;
    this.trayScroll = Math.min(0, Math.max(this.trayScroll, view - this.trayLength()));
  }

  private layoutTray() {
    const def = this.board.def;
    this.trayShown = this.board.tray.filter(
      (id) => (!this.edgesOnly || isEdgePiece(def.pieces[id], def)) && (!this.onlyPieces || this.onlyPieces.has(id)),
    );
    const shown = new Set(this.trayShown);
    // Sized on the biggest piece, so free shapes fit their cell too.
    const fit = (this.trayCell * 0.94) / (this.largestPiece() + 2 * this.pad);
    for (const id of this.board.tray) {
      const sprite = this.sprites[id];
      sprite.visible = shown.has(id);
      sprite.scale.set(this.baseScale * fit);
      sprite.rotation = (this.board.rot(id) * Math.PI) / 2;
    }
    this.trayShown.forEach((id, i) => {
      const p = this.traySlot(i);
      this.sprites[id].position.set(p.x, p.y);
    });
    this.clampTrayScroll();
    this.positionTray();
    this.cb.onTray?.(this.board.tray.length);
  }

  private positionTray() {
    const t = this.tray;
    this.trayContent.position.set(t.x + (this.trayHorizontal ? this.trayScroll : 0), t.y + (this.trayHorizontal ? 0 : this.trayScroll));
    this.requestRender();
  }

  /** Piece shown in La boîte under a screen point (its whole slot counts). */
  private trayPieceAt(p: Pt): number | undefined {
    const lx = p.x - this.tray.x - (this.trayHorizontal ? this.trayScroll : 0);
    const ly = p.y - this.tray.y - (this.trayHorizontal ? 0 : this.trayScroll);
    const c = this.trayCell;
    const lanes = Math.max(1, Math.round((this.trayHorizontal ? this.tray.h : this.tray.w) / c));
    const along = Math.floor((this.trayHorizontal ? lx : ly) / c);
    const lane = Math.floor((this.trayHorizontal ? ly : lx) / c);
    if (along < 0 || lane < 0 || lane >= lanes) return undefined;
    return this.trayShown[along * lanes + lane];
  }

  /** Where a piece dropped at a screen point goes in La boîte's order. */
  private trayIndexAt(p: Pt): number {
    const over = this.trayPieceAt(p);
    if (over === undefined) return Infinity;
    return this.board.tray.indexOf(over);
  }

  // ------------------------------------------------------------ rendering

  /**
   * On big puzzles, the placed pieces never move: they are drawn once into
   * a single picture instead of hundreds of sprites per frame.
   */
  private refreshLockedCache() {
    const layer = this.lockedLayer;
    if (this.board.pieceCount < CACHE_LOCKED_FROM || layer.children.length === 0) return;
    if (layer.isCachedAsTexture) {
      layer.updateCacheTexture();
    } else {
      const { width: W, height: H } = this.board.def.params;
      const resolution = Math.min(this.textureScale, CACHE_MAX_SIDE / (Math.max(W, H) * 1.1));
      layer.cacheAsTexture({ resolution, antialias: true });
    }
    this.requestRender();
  }

  /** Renders per second over the last second (only meaningful while something moves). */
  fps(): number {
    const now = performance.now();
    while (this.frames.length && now - this.frames[0] > 1000) this.frames.shift();
    return this.frames.length;
  }

  private requestRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      // The floating layer follows the table's pan and zoom.
      this.floatWorld.position.copyFrom(this.world.position);
      this.floatWorld.scale.copyFrom(this.world.scale);
      // The blur is set in screen pixels, so it follows the zoom.
      this.shadowBlur.strength = this.look.shadow.blur * this.pieceSize() * this.world.scale.x;
      Culler.shared.cull(this.app.stage, this.app.renderer.screen, false);
      const t = performance.now();
      this.app.render();
      if (!this.drawn) {
        this.drawn = true;
        note(`First drawing: ${Math.round(performance.now() - t)} ms`);
      }
      this.frames.push(performance.now());
      if (this.frames.length > 240) this.frames.shift();
    });
  }

  private toWorld(p: Pt): Pt {
    const s = this.world.scale.x;
    return { x: (p.x - this.world.x) / s, y: (p.y - this.world.y) / s };
  }

  private screenPoint(e: PointerEvent | WheelEvent): Pt {
    const r = this.app.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Free piece on the table under a world point, starting from the topmost. */
  private pieceAt(w: Pt): number | undefined {
    const children = this.pieceLayer.children;
    for (let k = children.length - 1; k >= 0; k--) {
      const id = this.spriteId.get(children[k])!;
      const b = this.board.def.pieces[id].bounds;
      // Point mapped into the "upright piece at its home" frame.
      const cx = this.board.x(id) + b.w / 2;
      const cy = this.board.y(id) + b.h / 2;
      const a = (-this.board.rot(id) * Math.PI) / 2;
      const dx = w.x - cx;
      const dy = w.y - cy;
      const local = {
        x: b.x + b.w / 2 + dx * Math.cos(a) - dy * Math.sin(a),
        y: b.y + b.h / 2 + dx * Math.sin(a) + dy * Math.cos(a),
      };
      if (local.x < b.x || local.y < b.y || local.x > b.x + b.w || local.y > b.y + b.h) continue;
      if (pointInPolygon(local, this.hitPolys[id])) return id;
    }
    return undefined;
  }

  private clampScale(s: number): number {
    const e = this.board.extent();
    const fit = Math.min(this.table.w / e.w, this.table.h / e.h);
    const short = Math.min(this.table.w, this.table.h);
    // Zoom in until a piece fills 70 % of the table, but not so far that one
    // pixel of the picture covers more than a few pixels of the screen, which
    // shows as squares. Always allow a piece about a quarter of the table.
    const sharp = maxZoom(this.textureScale, this.app.renderer?.resolution ?? 1);
    const floor = (0.25 * short) / this.pieceSize();
    const max = Math.min((0.7 * short) / this.pieceSize(), Math.max(sharp, floor));
    return Math.min(Math.max(s, fit * 0.4), Math.max(max, fit));
  }

  private zoomAt(screen: Pt, newScale: number) {
    const w = this.toWorld(screen);
    const s = this.clampScale(newScale);
    this.world.scale.set(s);
    this.world.position.set(screen.x - w.x * s, screen.y - w.y * s);
    this.requestRender();
  }

  // ------------------------------------------------------------ input

  private bindInput() {
    const canvas = this.app.canvas;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      canvas.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => canvas.removeEventListener(type, fn as EventListener));
    };
    if (!this.watchOnly) this.bindPointers(on);

    // The areas change size when the tablet is turned or the panel moves:
    // resize the canvas, measure again and redraw (rendering is on demand).
    const ro = new ResizeObserver(() => {
      const middle = () => ({ x: this.table.x + this.table.w / 2, y: this.table.y + this.table.h / 2 });
      const before = middle();
      this.app.resize();
      this.measure();
      this.layoutTray();
      // What was in the middle of the table stays there.
      const after = middle();
      this.world.position.set(this.world.x + after.x - before.x, this.world.y + after.y - before.y);
      this.requestRender();
    });
    ro.observe(this.host);
    ro.observe(this.regions.tray);
    this.cleanup.push(() => ro.disconnect());
  }

  private bindPointers(
    on: <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => void,
  ) {
    on('pointerdown', (e) => this.onDown(e));
    on('pointermove', (e) => this.onMove(e));
    on('pointerup', (e) => this.onUp(e));
    on('pointercancel', (e) => this.onUp(e, true));
    on('wheel', (e) => {
      e.preventDefault();
      const p = this.screenPoint(e);
      if (inside(p, this.tray)) {
        this.trayScroll -= e.deltaY + e.deltaX;
        this.clampTrayScroll();
        this.positionTray();
      } else if (!this.viewLocked) {
        this.zoomAt(p, this.world.scale.x * Math.exp(-e.deltaY * 0.0015));
      }
    }, { passive: false });
    on('contextmenu', (e) => e.preventDefault());
  }

  private onDown(e: PointerEvent) {
    const p = this.screenPoint(e);
    try {
      this.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already released or unknown: the gesture still works without capture.
    }

    if (inside(p, this.tray)) {
      const press: TrayPress = { id: this.trayPieceAt(p), start: p, last: p };
      this.trayPresses.set(e.pointerId, press);
      if (press.id !== undefined) {
        press.hold = window.setTimeout(() => {
          if (press.mode || this.trayPresses.get(e.pointerId) !== press) return;
          navigator.vibrate?.(12);
          this.liftFromTray(e.pointerId, press, press.start);
        }, HOLD_MS);
      }
      return;
    }
    if (!inside(p, this.table)) return;

    const w = this.toWorld(p);
    const id = this.pieceAt(w);
    const gid = id === undefined ? undefined : this.board.groupOf(id);
    const busy = gid !== undefined && [...this.drags.values()].some((d) => d.gid === gid);
    if (gid !== undefined && !busy) {
      this.startDrag(e.pointerId, gid, w, p);
      return;
    }

    if (this.viewLocked) return;
    // Empty table: one finger pans, two fingers zoom.
    this.tableTouches.set(e.pointerId, p);
    if (this.tableTouches.size === 2) {
      const [a, b] = [...this.tableTouches.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: this.world.scale.x, anchor: this.toWorld(mid) };
    }
  }

  private startDrag(pointerId: number, gid: number, w: Pt, p: Pt) {
    // Lifted pieces float above everything, the panel included.
    for (const m of this.board.membersOf(gid)) this.floatWorld.addChild(this.sprites[m]);
    this.drags.set(pointerId, { gid, last: w, start: p, t0: performance.now(), moved: false });
    this.requestRender();
  }

  private onMove(e: PointerEvent) {
    const p = this.screenPoint(e);

    const press = this.trayPresses.get(e.pointerId);
    if (press) {
      this.moveInTray(e.pointerId, press, p);
      return;
    }

    const drag = this.drags.get(e.pointerId);
    if (drag) {
      const w = this.toWorld(p);
      this.board.moveGroup(drag.gid, w.x - drag.last.x, w.y - drag.last.y);
      drag.last = w;
      if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > SLOP) drag.moved = true;
      for (const m of this.board.membersOf(drag.gid)) this.placeSprite(m);
      this.requestRender();
      return;
    }

    const last = this.tableTouches.get(e.pointerId);
    if (!last) return;
    this.tableTouches.set(e.pointerId, p);
    if (this.pinch && this.tableTouches.size >= 2) {
      const [a, b] = [...this.tableTouches.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = this.clampScale((this.pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.d0);
      this.world.scale.set(s);
      this.world.position.set(mid.x - this.pinch.anchor.x * s, mid.y - this.pinch.anchor.y * s);
    } else if (this.tableTouches.size === 1) {
      this.world.position.set(this.world.x + p.x - last.x, this.world.y + p.y - last.y);
    }
    this.requestRender();
  }

  /**
   * In La boîte, moving clearly along it scrolls; any other move on a piece
   * picks it up, as does holding the finger still. When all the pieces fit
   * there is nothing to scroll, so every move picks up.
   */
  private moveInTray(pointerId: number, press: TrayPress, p: Pt) {
    if (!press.mode) {
      const dx = p.x - press.start.x;
      const dy = p.y - press.start.y;
      if (Math.hypot(dx, dy) < SLOP) return;
      window.clearTimeout(press.hold);
      const [along, across] = this.trayHorizontal ? [dx, dy] : [dy, dx];
      const scrolls = this.trayLength() > (this.trayHorizontal ? this.tray.w : this.tray.h);
      const alongScroll = scrolls && Math.abs(along) > SCROLL_BIAS * Math.abs(across);
      press.mode = alongScroll || press.id === undefined ? 'scroll' : 'drag';
    }
    if (press.mode === 'scroll') {
      this.trayScroll += this.trayHorizontal ? p.x - press.last.x : p.y - press.last.y;
      press.last = p;
      this.clampTrayScroll();
      this.positionTray();
      return;
    }
    this.liftFromTray(pointerId, press, p);
  }

  /** The piece leaves La boîte and follows the finger on the table. */
  private liftFromTray(pointerId: number, press: TrayPress, p: Pt) {
    window.clearTimeout(press.hold);
    const id = press.id!;
    this.trayPresses.delete(pointerId);
    const b = this.board.def.pieces[id].bounds;
    const w = this.toWorld(p);
    this.board.unstore(id, w.x - b.w / 2, w.y - b.h / 2);
    this.home(id);
    this.layoutTray();
    this.startDrag(pointerId, this.board.groupOf(id), w, press.start);
    this.drags.get(pointerId)!.moved = true;
  }

  private onUp(e: PointerEvent, cancelled = false) {
    const p = this.screenPoint(e);

    const press = this.trayPresses.get(e.pointerId);
    if (press) {
      window.clearTimeout(press.hold);
      this.trayPresses.delete(e.pointerId);
      // A tap on a piece in La boîte turns it.
      if (!press.mode && !cancelled && press.id !== undefined && this.rotation) {
        this.board.rotate(press.id);
        this.layoutTray();
        this.cb.onChange({ merged: 0, locked: false });
      }
      return;
    }

    const drag = this.drags.get(e.pointerId);
    if (drag) {
      this.drags.delete(e.pointerId);
      this.endDrag(drag, p, cancelled);
      return;
    }

    this.tableTouches.delete(e.pointerId);
    if (this.tableTouches.size < 2) this.pinch = undefined;
  }

  private endDrag(drag: Drag, p: Pt, cancelled: boolean) {
    const members = this.board.membersOf(drag.gid);
    const single = members.length === 1 ? members[0] : undefined;

    // A quick tap on a loose piece turns it (when the puzzle uses rotation).
    const tap = !drag.moved && performance.now() - drag.t0 < 350;
    if (tap && !cancelled && this.rotation && single !== undefined) this.board.rotate(single);

    // Dropped on La boîte: put it away.
    if (!cancelled && single !== undefined && inside(p, this.tray) && this.board.store(single, this.trayIndexAt(p))) {
      this.home(single);
      this.layoutTray();
      this.cb.onChange({ merged: 0, locked: false });
      return;
    }

    const tol = Math.max(0.2 * this.pieceSize(), 14 / this.world.scale.x);
    const { gid, result } = this.board.drop(drag.gid, tol);
    for (const m of this.board.membersOf(gid)) this.home(m);
    if (result.locked) this.refreshLockedCache();
    if (result.merged > 0 || result.locked) {
      if (NATIVE) bridge().then((b) => b.vibrate(result.locked));
      else navigator.vibrate?.(result.locked ? 25 : 12);
      if (result.locked) sound.lock();
      else sound.snap();
      this.pulse(this.board.membersOf(gid), result.locked);
    }
    this.requestRender();
    this.cb.onChange(result);
    if (this.board.isComplete()) this.cb.onComplete();
  }
}

/** Adds a run of cubics to the current Graphics path. */
function traceCubics(g: Graphics, cubics: Cubic[], closed = true) {
  g.moveTo(cubics[0][0].x, cubics[0][0].y);
  for (const [, c1, c2, p] of cubics) g.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y);
  if (closed) g.closePath();
}

/** The system's "reduce motion" setting. */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function makeGhost(image: CanvasImageSource, W: number, H: number, maxSide: number): HTMLCanvasElement {
  // Also the finished picture shown at the end: full size on a tablet
  // (4096 px pages), 2048 px on a phone.
  const s = Math.min(1, maxSide / Math.max(W, H));
  const c = document.createElement('canvas');
  c.width = Math.round(W * s);
  c.height = Math.round(H * s);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, c.width, c.height);
  return c;
}
