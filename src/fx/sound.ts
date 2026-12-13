import { getSetting, setSetting } from '../storage/db';

/**
 * Soft sounds, made on the fly with Web Audio: no files to download or cache.
 * The audio context starts on the first touch, as browsers ask.
 */
let ctx: AudioContext | undefined;
let enabled = true;

getSetting<boolean>('sound', true).then((v) => (enabled = v));

export const soundOn = () => enabled;

export async function setSound(on: boolean): Promise<void> {
  enabled = on;
  await setSetting('sound', on);
}

function audio(): AudioContext | undefined {
  if (!enabled || typeof AudioContext === 'undefined') return undefined;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// Waking the context needs a user gesture: the first touch anywhere does it.
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => enabled && audio(), { once: true, capture: true });
}

/** A short struck note: a sine with a fast attack and an exponential fade. */
function knock(freq: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const osc = a.createOscillator();
  const env = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(env).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** Two pieces join: a low wooden knock. */
export const snap = () => {
  knock(330, 0, 0.09, 0.18, 'triangle');
  knock(660, 0, 0.04, 0.05);
};

/** A piece reaches its place on the board: a brighter knock. */
export const lock = () => {
  knock(520, 0, 0.1, 0.16, 'triangle');
  knock(1040, 0.03, 0.08, 0.06);
};

/** A tile slides or swaps. */
export const slide = () => knock(240, 0, 0.07, 0.12, 'triangle');

/** The puzzle is done: four rising bell notes. */
export const chime = () => {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    knock(f, i * 0.12, 0.9, 0.12);
    knock(f * 2, i * 0.12, 0.4, 0.03);
  });
};
