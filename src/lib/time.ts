export const IST_OFFSET_MIN = 330;
export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;

export interface ISTParts {
  y: number;
  m: number;
  d: number;
  h: number;
  min: number;
  s: number;
  dow: number;
}

export function istParts(date: Date): ISTParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MIN * MINUTE_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
    min: shifted.getUTCMinutes(),
    s: shifted.getUTCSeconds(),
    dow: shifted.getUTCDay(),
  };
}

export function istDateKey(date: Date): string {
  const p = istParts(date);
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

export function istMinutes(date: Date): number {
  const p = istParts(date);
  return p.h * 60 + p.min;
}

export function fromIST(y: number, m: number, d: number, h = 0, min = 0, s = 0): Date {
  return new Date(Date.UTC(y, m, d, h, min, s) - IST_OFFSET_MIN * MINUTE_MS);
}

export function startOfISTDay(date: Date): Date {
  const p = istParts(date);
  return fromIST(p.y, p.m, p.d, 0, 0, 0);
}

export function addDaysIST(date: Date, days: number): Date {
  const p = istParts(date);
  return fromIST(p.y, p.m, p.d + days, p.h, p.min, p.s);
}

export function atISTMinutes(base: Date, minutes: number): Date {
  const day = startOfISTDay(base);
  return new Date(day.getTime() + minutes * MINUTE_MS);
}

export function roundUpTo30(date: Date): Date {
  const ms = date.getTime();
  const step = 30 * MINUTE_MS;
  return new Date(Math.ceil(ms / step) * step);
}

export function roundDownTo30(date: Date): Date {
  const ms = date.getTime();
  const step = 30 * MINUTE_MS;
  return new Date(Math.floor(ms / step) * step);
}

export function formatClock(date: Date): string {
  const p = istParts(date);
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  const mm = p.min === 0 ? '' : `:${String(p.min).padStart(2, '0')}`;
  return `${h12}${mm} ${p.h >= 12 ? 'PM' : 'AM'}`;
}

function hindiPeriod(hour: number): string {
  if (hour >= 5 && hour < 12) return 'सुबह';
  if (hour >= 12 && hour < 16) return 'दोपहर';
  if (hour >= 16 && hour < 20) return 'शाम';
  return 'रात';
}

export function formatWindow(start: Date, end: Date, lang: 'hi' | 'hinglish' | 'en', tomorrow = false): string {
  const s = istParts(start);
  const e = istParts(end);
  const sh = s.h % 12 === 0 ? 12 : s.h % 12;
  const eh = e.h % 12 === 0 ? 12 : e.h % 12;
  const sm = s.min === 0 ? '' : `:${String(s.min).padStart(2, '0')}`;
  const em = e.min === 0 ? '' : `:${String(e.min).padStart(2, '0')}`;
  const prefix = tomorrow ? (lang === 'hi' ? 'कल ' : 'tomorrow ') : '';
  if (lang === 'hi') {
    const period = hindiPeriod(s.h);
    return `${prefix}${period} ${sh}${sm}–${eh}${em} बजे`;
  }
  if (s.h >= 12 && e.h >= 12) return `${prefix}${sh}${sm}–${eh}${em} PM`;
  if (s.h < 12 && e.h < 12) return `${prefix}${sh}${sm}–${eh}${em} AM`;
  return `${prefix}${sh}${sm} ${s.h < 12 ? 'AM' : 'PM'}–${eh}${em} ${e.h < 12 ? 'AM' : 'PM'}`;
}

export function formatTime(date: Date): string {
  return formatClock(date);
}

export function formatIST(date: Date): string {
  const p = istParts(date);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${p.d} ${months[p.m]}, ${formatClock(date)} IST`;
}

export function formatRelative(date: Date, now: Date): string {
  const diff = Math.round((now.getTime() - date.getTime()) / MINUTE_MS);
  if (diff < 1) return 'just now';
  if (diff < 60) return `${diff} min ago`;
  if (diff < 24 * 60) return `${Math.floor(diff / 60)} hr ago`;
  return formatIST(date);
}

/** Parse a time mention into minutes since midnight IST. Returns all candidates. */
export function parseTimeMentions(text: string): number[] {
  const out: number[] = [];
  const cleaned = text
    .replace(/SR-[A-Z]{3}-\d{4}/gi, ' ')
    .replace(/[₹$]\s?\d+(?:[.,]\d+)?/g, ' ');

  const push = (h: number, m: number, period?: string) => {
    if (!Number.isFinite(h) || !Number.isFinite(m)) return;
    let hour = h;
    const p = (period || '').toLowerCase();
    if (p === 'pm' || p === 'baje' || p === 'बजे' || /shaam|sham|raat|evening|night|शाम|रात/.test(p)) {
      if (hour < 12) hour += 12;
    } else if (p === 'am' || /subah|morning|सुबह/.test(p)) {
      if (hour === 12) hour = 0;
    } else if (p === 'dopahar' || /दोपहर|afternoon/.test(p)) {
      if (hour < 12) hour += 12;
    }
    if (hour >= 0 && hour < 24 && m >= 0 && m < 60) out.push(hour * 60 + m);
  };

  // Ranges first: 4-6 PM / 4 to 6 pm / 4–6 baje
  const rangeRe =
    /(\d{1,2})(?::(\d{2}))?\s*(?:-|–|—|to|se)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|बजे)?/gi;
  let m: RegExpExecArray | null;
  while ((m = rangeRe.exec(cleaned))) {
    const p = m[5] || '';
    push(Number(m[1]), Number(m[2] || 0), p);
    push(Number(m[3]), Number(m[4] || 0), p);
  }

  // Ranges were already interpreted; do not read their endpoints again as 24h times.
  const withoutRanges = cleaned.replace(
    /(\d{1,2})(?::(\d{2}))?\s*(?:-|–|—|to|se)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|बजे)?/gi,
    ' ',
  );

  // 4:00 PM / 4 pm
  const clockRe = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi;
  while ((m = clockRe.exec(withoutRanges))) {
    push(Number(m[1]), Number(m[2] || 0), m[3]);
  }

  // 16:00
  const h24Re = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;
  while ((m = h24Re.exec(withoutRanges))) {
    // "4:00 PM" was already read as a 12-hour clock time; don't also read it as 04:00.
    const after = withoutRanges.slice(m.index + m[0].length, m.index + m[0].length + 8);
    if (/^\s*(am|pm|baje|बजे)\b/i.test(after)) continue;
    push(Number(m[1]), Number(m[2]));
  }

  // 4 baje / शाम 4 बजे
  const bajeRe = /(subah|dopahar|shaam|sham|raat|सुबह|दोपहर|शाम|रात)?\s*(\d{1,2})(?::(\d{2}))?\s*(?:baje|बजे)/gi;
  while ((m = bajeRe.exec(withoutRanges))) {
    push(Number(m[2]), Number(m[3] || 0), m[1] || 'pm');
  }

  return [...new Set(out)];
}
