/**
 * The latest errors and notes, kept in memory only, so that debug mode can
 * show what went wrong before it was turned on.
 */
const MAX_LINES = 200;
const lines: string[] = [];

/** Adds a line to the log. Never pass file names or anything personal. */
export function note(text: string): void {
  lines.push(`${new Date().toTimeString().slice(0, 8)} ${text}`);
  if (lines.length > MAX_LINES) lines.shift();
}

/** Notes how long each step takes: call the result after every step. */
export function stopwatch(what: string): (step: string) => void {
  let last = performance.now();
  return (step) => {
    const now = performance.now();
    note(`${what}: ${step} in ${Math.round(now - last)} ms`);
    last = now;
  };
}

export const logText = () => lines.join('\n');

/** An error with its message and the start of its stack, or any other value as text. */
export function describe(value: unknown): string {
  if (!(value instanceof Error)) return String(value);
  const stack = value.stack?.split('\n').slice(0, 5).join('\n');
  // Safari's stack leaves the message out, Chrome's starts with it.
  const head = `${value.name}: ${value.message}`;
  return !stack ? head : stack.startsWith(head) ? stack : `${head}\n${stack}`;
}

if (typeof window !== 'undefined') {
  for (const level of ['warn', 'error'] as const) {
    const real = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      real(...args);
      note(`[${level}] ${args.map(describe).join(' ')}`);
    };
  }
  window.addEventListener('error', (e) => note(`[uncaught] ${describe(e.error ?? e.message)}`));
  window.addEventListener('unhandledrejection', (e) => note(`[promise] ${describe(e.reason)}`));
}
