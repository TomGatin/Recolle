import { Application, BlurFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { flatten, pointInPolygon, type Cubic, type Pt } from '../generator/geometry';
import { cutLines } from '../generator/puzzle';
import type { GameLook } from '../theme/themes';
import { Board, type SnapResult } from './board';
import { pieceTextureScale, renderPiece } from './textures';

export interface GameCallbacks {
  /** The board state changed (to be saved). */
  onChange(result: SnapResult): void;
  onComplete(): void;
}

interface Drag {
  pointerId: number;
  gid: number;
  last: Pt;
}

/**
 * Renders the puzzle with PixiJS and handles touch: drag a piece, pan the
 * view with one finger, zoom with two fingers or the mouse wheel.
 * Renders on demand (no permanent loop) to save battery.
 */
export class GameView {
  private app = new Application();
  private world = new Container();
  private boardLayer = new Container();
  private lockedLayer = new Container();
  /** Shadows of the free pieces, drawn as one layer so overlaps stay even. */
  private shadowLayer = new Container();
  private pieceLayer = new Container();
  private boardShape = new Graphics();
  private shadowBlur = new BlurFilter({ strength: 0, quality: 3 });
  private ghost?: Sprite;
  private sprites: Sprite[] = [];
  private shadows: Sprite[] = [];
  private spriteId = new Map<unknown, number>();
  private hitPolys: Pt[][] = [];
  private pad = 0;
  private pointers = new Map<number, Pt>();
  private drag?: Drag;
  private pan?: { pointerId: number; last: Pt };
  private pinch?: { d0: number; s0: number; anchor: Pt };
  private renderQueued = false;
  private cleanup: Array<() => void> = [];

  private constructor(
    private host: HTMLElement,
    private board: Board,
    private cb: GameCallbacks,
    private look: GameLook,
  ) {}

  static async create(
    host: HTMLElement,
    board: Board,
    image: CanvasImageSource,
    look: GameLook,
    cb: GameCallbacks,
    onLoading?: (fraction: number) => void,
  ): Promise<GameView> {
    const view = new GameView(host, board, cb, look);
    await view.init(image, onLoading);
    return view;
  }

  private async init(image: CanvasImageSource, onLoading?: (fraction: number) => void) {
    await this.app.init({
      resizeTo: this.host,
      autoStart: false,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      background: this.look.table,
    });
    this.host.appendChild(this.app.canvas);
    this.app.canvas.style.touchAction = 'none';
    this.app.stage.addChild(this.world);
    this.world.addChild(this.boardLayer, this.lockedLayer, this.shadowLayer, this.pieceLayer);

    const def = this.board.def;
    const { width: W, height: H } = def.params;
    this.boardLayer.addChild(this.boardShape);
    this.ghost = new Sprite(Texture.from(makeGhost(image, W, H)));
    this.ghost.width = W;
    this.ghost.height = H;
    this.ghost.visible = false;
    this.boardLayer.addChild(this.ghost);

    const { scale, pad } = pieceTextureScale(def);
    this.pad = pad;
    const n = def.pieces.length;
    for (let i = 0; i < n; i++) {
      const piece = def.pieces[i];
      const img = renderPiece(piece, def, image, scale, pad);
      const texture = Texture.from(img.canvas);
      const sprite = new Sprite(texture);
      sprite.scale.set(1 / scale);
      this.sprites.push(sprite);
      // Same texture, tinted: the piece's silhouette becomes its shadow.
      const shadow = new Sprite(texture);
      shadow.scale.set(1 / scale);
      this.shadows.push(shadow);
      this.shadowLayer.addChild(shadow);
      this.spriteId.set(sprite, i);
      this.hitPolys.push(flatten(piece.outline, 6));
      this.placeSprite(i);
      (this.board.isLocked(i) ? this.lockedLayer : this.pieceLayer).addChild(sprite);
      shadow.visible = !this.board.isLocked(i);
      if (i % 24 === 23) {
        onLoading?.((i + 1) / n);
        await nextFrame();
      }
    }
    onLoading?.(1);

    this.setLook(this.look);
    this.bindInput();
    this.fitView();
  }

  /** Applies a theme's table, board and shadow; works mid-game. */
  setLook(look: GameLook): void {
    this.look = look;
    const def = this.board.def;
    const { width: W, height: H } = def.params;
    const size = Math.min(def.pieceWidth, def.pieceHeight);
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
    if (this.ghost) this.ghost.alpha = look.ghostAlpha;
    this.app.renderer.background.color = look.table;
    this.requestRender();
  }

  setGhost(visible: boolean): void {
    if (this.ghost) this.ghost.visible = visible;
    this.requestRender();
  }

  /** Fits the view to the board and every piece. */
  fitView(): void {
    const e = this.board.extent();
    const m = 0.04 * Math.max(e.w, e.h);
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const s = Math.min(sw / (e.w + 2 * m), sh / (e.h + 2 * m));
    this.world.scale.set(s);
    this.world.position.set(sw / 2 - (e.x + e.w / 2) * s, sh / 2 - (e.y + e.h / 2) * s);
    this.requestRender();
  }

  destroy(): void {
    for (const off of this.cleanup) off();
    this.app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
  }

  private requestRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      // The blur is set in screen pixels, so it follows the zoom.
      const def = this.board.def;
      this.shadowBlur.strength =
        this.look.shadow.blur * Math.min(def.pieceWidth, def.pieceHeight) * this.world.scale.x;
      this.app.render();
    });
  }

  private placeSprite(id: number) {
    const x = this.board.x(id) - this.pad;
    const y = this.board.y(id) - this.pad;
    this.sprites[id].position.set(x, y);
    this.shadows[id].position.set(x, y);
  }

  private toWorld(p: Pt): Pt {
    const s = this.world.scale.x;
    return { x: (p.x - this.world.x) / s, y: (p.y - this.world.y) / s };
  }

  private screenPoint(e: PointerEvent | WheelEvent): Pt {
    const r = this.app.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Free (not locked) piece under the point, starting from the topmost. */
  private pieceAt(w: Pt): number | undefined {
    const children = this.pieceLayer.children;
    for (let k = children.length - 1; k >= 0; k--) {
      const id = this.spriteId.get(children[k])!;
      const b = this.board.def.pieces[id].bounds;
      // Point mapped into the "piece at its home" frame.
      const local = { x: w.x - this.board.x(id) + b.x, y: w.y - this.board.y(id) + b.y };
      if (local.x < b.x || local.y < b.y || local.x > b.x + b.w || local.y > b.y + b.h) continue;
      if (pointInPolygon(local, this.hitPolys[id])) return id;
    }
    return undefined;
  }

  private clampScale(s: number): number {
    const def = this.board.def;
    const e = this.board.extent();
    const fit = Math.min(this.app.screen.width / e.w, this.app.screen.height / e.h);
    const max =
      (0.7 * Math.min(this.app.screen.width, this.app.screen.height)) / Math.min(def.pieceWidth, def.pieceHeight);
    return Math.min(Math.max(s, fit * 0.4), Math.max(max, fit));
  }

  private zoomAt(screen: Pt, newScale: number) {
    const w = this.toWorld(screen);
    const s = this.clampScale(newScale);
    this.world.scale.set(s);
    this.world.position.set(screen.x - w.x * s, screen.y - w.y * s);
    this.requestRender();
  }

  private bindInput() {
    const canvas = this.app.canvas;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      canvas.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => canvas.removeEventListener(type, fn as EventListener));
    };
    on('pointerdown', (e) => this.onDown(e));
    on('pointermove', (e) => this.onMove(e));
    on('pointerup', (e) => this.onUp(e));
    on('pointercancel', (e) => this.onUp(e));
    on('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(this.screenPoint(e), this.world.scale.x * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    on('contextmenu', (e) => e.preventDefault());

    // The stage changes size when the tablet is turned or the panel moves:
    // resize the canvas and redraw (rendering is on demand).
    const ro = new ResizeObserver(() => {
      this.app.resize();
      this.requestRender();
    });
    ro.observe(this.host);
    this.cleanup.push(() => ro.disconnect());
  }

  private onDown(e: PointerEvent) {
    const p = this.screenPoint(e);
    this.pointers.set(e.pointerId, p);
    try {
      this.app.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already released or unknown: the gesture still works without capture.
    }

    if (this.pointers.size === 2) {
      // Second finger: drop the current piece and switch to zooming.
      if (this.drag) this.endDrag();
      this.pan = undefined;
      const [a, b] = [...this.pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: this.world.scale.x, anchor: this.toWorld(mid) };
      return;
    }
    if (this.pointers.size > 2) return;

    const w = this.toWorld(p);
    const id = this.pieceAt(w);
    if (id !== undefined) {
      const gid = this.board.groupOf(id);
      for (const m of this.board.membersOf(gid)) this.pieceLayer.addChild(this.sprites[m]);
      this.drag = { pointerId: e.pointerId, gid, last: w };
    } else {
      this.pan = { pointerId: e.pointerId, last: p };
    }
    this.requestRender();
  }

  private onMove(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    const p = this.screenPoint(e);
    this.pointers.set(e.pointerId, p);

    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = this.clampScale((this.pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.d0);
      this.world.scale.set(s);
      this.world.position.set(mid.x - this.pinch.anchor.x * s, mid.y - this.pinch.anchor.y * s);
      this.requestRender();
    } else if (this.drag?.pointerId === e.pointerId) {
      const w = this.toWorld(p);
      this.board.moveGroup(this.drag.gid, w.x - this.drag.last.x, w.y - this.drag.last.y);
      this.drag.last = w;
      for (const m of this.board.membersOf(this.drag.gid)) this.placeSprite(m);
      this.requestRender();
    } else if (this.pan?.pointerId === e.pointerId) {
      this.world.position.set(this.world.x + p.x - this.pan.last.x, this.world.y + p.y - this.pan.last.y);
      this.pan.last = p;
      this.requestRender();
    }
  }

  private onUp(e: PointerEvent) {
    this.pointers.delete(e.pointerId);
    if (this.drag?.pointerId === e.pointerId) this.endDrag();
    if (this.pan?.pointerId === e.pointerId) this.pan = undefined;
    if (this.pinch && this.pointers.size < 2) {
      this.pinch = undefined;
      // The remaining finger resumes panning, without a jump.
      const rest = [...this.pointers.entries()][0];
      if (rest) this.pan = { pointerId: rest[0], last: rest[1] };
    }
  }

  private endDrag() {
    const drag = this.drag!;
    this.drag = undefined;
    const def = this.board.def;
    const tol = Math.max(0.2 * Math.min(def.pieceWidth, def.pieceHeight), 14 / this.world.scale.x);
    const { gid, result } = this.board.drop(drag.gid, tol);
    const members = this.board.membersOf(gid);
    for (const m of members) this.placeSprite(m);
    if (result.locked) {
      // Locked pieces go below the free ones and no longer move.
      // Lying flat on the board, they cast no shadow.
      for (const m of members) {
        this.lockedLayer.addChild(this.sprites[m]);
        this.shadows[m].visible = false;
      }
    }
    if (result.merged > 0 || result.locked) navigator.vibrate?.(result.locked ? 25 : 12);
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

function makeGhost(image: CanvasImageSource, W: number, H: number): HTMLCanvasElement {
  const s = Math.min(1, 1024 / Math.max(W, H));
  const c = document.createElement('canvas');
  c.width = Math.round(W * s);
  c.height = Math.round(H * s);
  c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height);
  return c;
}

function nextFrame(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => r()));
}
