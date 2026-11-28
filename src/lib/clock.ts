import { istMinutes } from './time';

/**
 * Demo clock. The courier only delivers 9 AM to 9 PM IST, so a reviewer opening
 * the demo at night would see every delay pushed to "tomorrow". Outside 10 AM-3 PM IST
 * the app pretends it is 2:30 PM IST today and then keeps ticking normally.
 * Stored in localStorage so a reload keeps the same clock.
 */
const KEY = 'sr-demo-clock';
const DEMO_MIN = 14 * 60 + 30;
const REANCHOR_MS = 12 * 3_600_000;

interface Anchor {
  real: number;
  demo: number;
}

function load(): Anchor {
  const real = Date.now();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Anchor | null;
    if (saved && real - saved.real < REANCHOR_MS && real >= saved.real) return saved;
  } catch {
    // storage blocked: fall through
  }
  const mins = istMinutes(new Date(real));
  const demo = mins >= 10 * 60 && mins < 15 * 60 ? real : real + (DEMO_MIN - mins) * 60_000;
  const anchor = { real, demo };
  try {
    localStorage.setItem(KEY, JSON.stringify(anchor));
  } catch {
    // ignore
  }
  return anchor;
}

let anchor = load();

export function appNow(): Date {
  return new Date(anchor.demo + (Date.now() - anchor.real));
}

/** True when the app clock is not the real clock. */
export function isDemoClock(): boolean {
  return Math.abs(anchor.demo - anchor.real) > 60_000;
}

/** Call on Reset so the demo starts from a fresh anchor. */
export function resetClock(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  anchor = load();
}
