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

/** Throws confetti over the whole page; resolves when the last one has fallen. */
export function throwConfetti(colors: string[], n = 160): Promise<void> {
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
  const ps = spawn(Date.now() & 0xffff, n, w, h, colors);
  let last = performance.now();
  const t0 = last;
  return new Promise((done) => {
    const frame = (now: number) => {
      step(ps, Math.min(0.05, (now - last) / 1000));
      last = now;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      const fade = Math.max(0, Math.min(1, (4200 - (now - t0)) / 800));
      for (const p of ps) {
        if (p.y > h + 20) continue;
        alive = true;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        // Flipping: the ribbon's width shrinks and grows as it turns.
        ctx.scale(1, Math.cos(p.spin * 1.7));
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (alive && fade > 0) requestAnimationFrame(frame);
      else {
        canvas.remove();
        done();
      }
    };
    requestAnimationFrame(frame);
  });
}
