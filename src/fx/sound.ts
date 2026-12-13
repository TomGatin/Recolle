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

/**
 * A small room around the bell notes: a reverb built from decaying noise,
 * so the notes ring instead of stopping dead.
 */
let room: ConvolverNode | undefined;
function reverb(a: AudioContext): ConvolverNode {
  if (room) return room;
  const seconds = 2.4;
  const len = Math.round(a.sampleRate * seconds);
  const ir = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
  }
  room = a.createConvolver();
  room.buffer = ir;
  const wet = a.createGain();
  wet.gain.value = 0.35;
  room.connect(wet).connect(a.destination);
  return room;
}

/**
 * One celesta-like note: a warm fundamental from two slightly detuned
 * voices, a quick metallic strike on top that dies fast, and the room.
 */
function bell(a: AudioContext, freq: number, at: number, velocity: number) {
  const t = a.currentTime + at;
  const out = a.createGain();
  out.gain.value = velocity;
  out.connect(a.destination);
  out.connect(reverb(a));
  // [ratio to the note, loudness, how long it rings in seconds]
  const partials: Array<[number, number, number]> = [
    [1, 0.5, 1.8],
    [1.0035, 0.35, 1.5],
    [2, 0.12, 0.7],
    [3.01, 0.05, 0.35],
    [5.4, 0.04, 0.12],
  ];
  for (const [ratio, amp, ring] of partials) {
    const osc = a.createOscillator();
    const env = a.createGain();
    osc.frequency.value = freq * ratio;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(amp, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + ring + 0.05);
  }
}

/** The puzzle is done: a short music-box phrase landing on a ringing chord. */
export const chime = () => {
  const a = audio();
  if (!a) return;
  // Played by a person: slightly uneven timing and touch.
  const notes: Array<[number, number, number]> = [
    [659.25, 0, 0.16], // E5
    [783.99, 0.12, 0.17], // G5
    [1046.5, 0.25, 0.2], // C6
    [523.25, 0.45, 0.12], // C5, the chord below
    [1318.5, 0.46, 0.16], // E6
    [1567.98, 0.475, 0.13], // G6
  ];
  for (const [f, at, v] of notes) bell(a, f, at + Math.random() * 0.012, v);
};
