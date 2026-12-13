import { createRng } from '../generator/rng';

/** One paper ribbon. Positions in CSS pixels, speeds in pixels per second. */
export interface Confetto {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Turning angle (radians) and its speed: the ribbon flips as it falls. */
  spin: number;
  vspin: number;
  w: number;
  h: number;
  color: string;
}

const GRAVITY = 900;
/** Air slows the ribbons down: share of the speed kept each second. */
const DRAG = 0.35;

/**
 * Ribbons thrown up from the two bottom corners of a w×h screen, towards
 * the middle, like two party poppers.
 */
export function spawn(seed: number, n: number, w: number, h: number, colors: string[]): Confetto[] {
  const rnd = createRng(seed);
  return Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0;
    const angle = -Math.PI / 2 + (left ? 1 : -1) * (0.25 + rnd() * 0.45);
    const speed = (0.9 + rnd() * 0.7) * Math.max(700, h * 1.25);
    const size = 7 + rnd() * 7;
    return {
      x: left ? 0 : w,
      y: h,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      spin: rnd() * Math.PI * 2,
      vspin: (rnd() - 0.5) * 18,
      w: size,
      h: size * 0.45,
      color: colors[Math.floor(rnd() * colors.length)],
    };
  });
}

/** Moves the ribbons forward by dt seconds. */
export function step(ps: Confetto[], dt: number): void {
  const keep = DRAG ** dt;
  for (const p of ps) {
    p.vx *= keep;
    p.vy = p.vy * keep + GRAVITY * dt;
    // Falling paper does not go faster than this.
    if (p.vy > 420) p.vy = 420;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.spin += p.vspin * dt;
  }
}

/** A paper streamer: a chain of points that unrolls behind its head. */
export interface Streamer {
  /** Current and previous positions (Verlet integration), head first. */
  x: number[];
  y: number[];
  px: number[];
  py: number[];
  /** Length of one link, in CSS pixels. */
  seg: number;
  width: number;
  color: string;
  /** Where the ribbon is in its twist, and how tight the twists are. */
  phase: number;
  twist: number;
}

const STEP = 1 / 120;

/**
 * Streamers fired from the two bottom corners, like two ribbon cannons
 * aimed up and towards the middle.
 */
export function spawnStreamers(seed: number, n: number, w: number, h: number, colors: string[]): Streamer[] {
  const rnd = createRng(seed ^ 0x5bd1e995);
  const links = 22;
  return Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0;
    const angle = -Math.PI / 2 + (left ? 1 : -1) * (0.2 + rnd() * 0.5);
    const speed = (0.75 + rnd() * 0.5) * Math.max(900, h * 1.7);
    const x0 = left ? -4 : w + 4;
    const y0 = h + 4;
    const x = new Array(links).fill(x0);
    const y = new Array(links).fill(y0);
    const px = [...x];
    const py = [...y];
    // The head starts with the cannon's speed; the rest is pulled along.
    px[0] = x0 - Math.cos(angle) * speed * STEP;
    py[0] = y0 - Math.sin(angle) * speed * STEP;
    return {
      x,
      y,
      px,
      py,
      seg: Math.max(10, h * 0.018) * (0.8 + rnd() * 0.4),
      width: 7 + rnd() * 5,
      color: colors[Math.floor(rnd() * colors.length)],
      phase: rnd() * Math.PI * 2,
      twist: 0.35 + rnd() * 0.35,
    };
  });
}

/** Moves the streamers forward by dt seconds (in small fixed steps). */
export function stepStreamers(ss: Streamer[], dt: number, time = 0): void {
  for (let t = 0; t < dt - 1e-9; t += STEP) {
    const h = Math.min(STEP, dt - t);
    for (const s of ss) {
      const n = s.x.length;
      for (let i = 0; i < n; i++) {
        // Paper is light: the air brakes it hard, the tail even more.
        const keep = 0.992 - 0.004 * (i / n);
        const vx = (s.x[i] - s.px[i]) * keep;
        let vy = (s.y[i] - s.py[i]) * keep;
        // Falling paper flutters, and does not go faster than this.
        vy = Math.min(vy, 340 * h);
        s.px[i] = s.x[i];
        s.py[i] = s.y[i];
        const flutter = Math.sin((time + t) * 7 + i * 0.7 + s.phase) * 90;
        s.x[i] += vx + flutter * h * h;
        s.y[i] += vy + 520 * h * h;
      }
      // Each link is a string, not a rod: it only stops the points drifting apart.
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < n; i++) {
          const dx = s.x[i] - s.x[i - 1];
          const dy = s.y[i] - s.y[i - 1];
          const d = Math.hypot(dx, dy);
          if (d > s.seg) {
            const k = (d - s.seg) / d;
            s.x[i] -= dx * k;
            s.y[i] -= dy * k;
          }
        }
      }
    }
  }
}

/** Draws a streamer as one twisting band: narrow where it turns edge-on, shaded on its back. */
function drawStreamer(ctx: CanvasRenderingContext2D, s: Streamer, time: number) {
  const n = s.x.length;
  const lx: number[] = [];
  const ly: number[] = [];
  const rx: number[] = [];
  const ry: number[] = [];
  const turn: number[] = [];
  for (let i = 0; i < n; i++) {
    // The band's direction at a point, from its two neighbours.
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    let dx = s.x[b] - s.x[a];
    let dy = s.y[b] - s.y[a];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    turn[i] = Math.cos(s.phase + i * s.twist + time * 3);
    const half = (s.width / 2) * Math.max(0.15, Math.abs(turn[i]));
    lx[i] = s.x[i] - dy * half;
    ly[i] = s.y[i] + dx * half;
    rx[i] = s.x[i] + dy * half;
    ry[i] = s.y[i] - dx * half;
  }
  ctx.fillStyle = s.color;
  ctx.beginPath();
  ctx.moveTo(lx[0], ly[0]);
  for (let i = 1; i < n; i++) ctx.lineTo(lx[i], ly[i]);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
  ctx.closePath();
  ctx.fill();
  // The back of the paper, where the band has turned over.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.beginPath();
  for (let i = 1; i < n; i++) {
    if (turn[i - 1] + turn[i] >= 0) continue;
    ctx.moveTo(lx[i - 1], ly[i - 1]);
    ctx.lineTo(lx[i], ly[i]);
    ctx.lineTo(rx[i], ry[i]);
    ctx.lineTo(rx[i - 1], ry[i - 1]);
    ctx.closePath();
  }
  ctx.fill();
}

/**
 * Two ribbon cannons go off from the bottom corners: streamers unroll across
 * the screen with a few bits of confetti, then drift down. Resolves when done.
 */
export function throwConfetti(colors: string[], streamers = 26, bits = 70): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = innerWidth;
  const h = innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const seed = Date.now() & 0xffff;
  const ss = spawnStreamers(seed, streamers, w, h, colors);
  const ps = spawn(seed, bits, w, h, colors);
  let last = performance.now();
  const t0 = last;
  const LIFE = 3600;
  return new Promise((done) => {
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      const time = (now - t0) / 1000;
      last = now;
      stepStreamers(ss, dt, time);
      step(ps, dt);
      ctx.clearRect(0, 0, w, h);
      const fade = Math.max(0, Math.min(1, (LIFE - (now - t0)) / 700));
      ctx.globalAlpha = fade;
      // The cannons' puff, for a quarter of a second.
      if (time < 0.25) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * (1 - time / 0.25)})`;
        for (const x of [0, w]) {
          ctx.beginPath();
          ctx.arc(x, h, 40 + time * 260, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      let alive = false;
      for (const s of ss) {
        if (Math.min(...s.y) > h + 10) continue;
        alive = true;
        drawStreamer(ctx, s, time);
      }
      for (const p of ps) {
        if (p.y > h + 20) continue;
        alive = true;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        ctx.scale(1, Math.cos(p.spin * 1.7));
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if ((alive || time < 0.3) && fade > 0) requestAnimationFrame(frame);
      else {
        canvas.remove();
        done();
      }
    };
    requestAnimationFrame(frame);
  });
}
