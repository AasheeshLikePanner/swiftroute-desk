import { appNow } from '../lib/clock';
import type { ParsedNote, Rider } from '../data/types';
import { fromIST, istDateKey, istMinutes } from '../lib/time';
import { parseRiderNote } from './parse';
import { SYSTEM_LINE_PATTERNS } from './lexicon';

export interface WhatsAppRow {
  index: number;
  date: Date | null;
  senderRaw: string | null;
  riderId: string | null;
  riderName: string | null;
  text: string;
  isException: boolean;
  parsed?: ParsedNote;
  ignoredReason?: string;
  older: boolean;
  unknownSender: boolean;
  duplicateOf?: number;
}

export interface WhatsAppParseResult {
  rows: WhatsAppRow[];
  exceptions: WhatsAppRow[];
  ignored: number;
  olderSkipped: number;
  systemSkipped: number;
  unknownSenders: string[];
  total: number;
}

interface RawLine {
  date: Date | null;
  senderRaw: string | null;
  text: string;
  index: number;
}

const ANDROID_RE = /^(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)\s*[-–—]\s*([^:]{1,80}):\s?([\s\S]*)$/i;
const IOS_RE = /^\[(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)\]\s*([^:]{1,80}):\s?([\s\S]*)$/i;
const PLAIN_RE = /^([^:\n]{1,60}):\s*([\s\S]*)$/;

function isSystemLine(text: string): boolean {
  return SYSTEM_LINE_PATTERNS.some((re) => re.test(text.trim()));
}

function parseDateParts(dateStr: string): { y: number; m: number; d: number } | null {
  const parts = dateStr.split('/').map((x) => Number(x));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  let [d, m, y] = parts;
  if (y < 100) y += 2000;
  // India uses dd/mm. If the first number cannot be a day, swap.
  if (d > 31) return null;
  if (m > 12) [d, m] = [m, d];
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m: m - 1, d };
}

function parseTimeParts(timeStr: string): { h: number; min: number; s: number } | null {
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3] || 0);
  const period = (m[4] || '').toLowerCase();
  if (period === 'pm' && h < 12) h += 12;
  if (period === 'am' && h === 12) h = 0;
  if (h > 23 || min > 59 || s > 59) return null;
  return { h, min, s };
}

function parseTimestamp(dateStr: string, timeStr: string): Date | null {
  const d = parseDateParts(dateStr);
  const t = parseTimeParts(timeStr);
  if (!d || !t) return null;
  return fromIST(d.y, d.m, d.d, t.h, t.min, t.s);
}

function digitsOnly(s: string): string {
  return s.replace(/\D/g, '');
}

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const cur = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

export function matchRider(sender: string | null, riders: Rider[]): Rider | null {
  if (!sender) return null;
  const raw = sender.trim();
  const name = normalizeName(raw);
  const phone = digitsOnly(raw);

  for (const rider of riders) {
    const rPhone = digitsOnly(rider.phone);
    if (phone.length >= 10 && (rPhone.endsWith(phone.slice(-10)) || phone.endsWith(rPhone.slice(-10)))) return rider;
    const rName = normalizeName(rider.name);
    const first = rName.split(' ')[0];
    if (name === rName || name === first || name.includes(rName) || rName.includes(name)) return rider;
    if (name.split(' ').includes(first)) return rider;
    if (editDistance(name, rName) <= 2 || editDistance(name, first) <= 1) return rider;
  }
  return null;
}

function parseLines(text: string): RawLine[] {
  const lines = text.replace(/[\u202F\u00A0]/g, ' ').replace(/\r\n/g, '\n').split('\n');
  const out: RawLine[] = [];
  let index = 0;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (isSystemLine(line)) {
      out.push({ date: null, senderRaw: null, text: line, index: index++ });
      continue;
    }

    const m = line.match(ANDROID_RE) || line.match(IOS_RE);
    if (m) {
      out.push({
        date: parseTimestamp(m[1], m[2]),
        senderRaw: m[3].trim(),
        text: m[4].trim(),
        index: index++,
      });
      continue;
    }

    const plain = line.match(PLAIN_RE);
    if (plain && !/^\d{1,2}:\d{2}/.test(plain[1])) {
      out.push({ date: null, senderRaw: plain[1].trim(), text: plain[2].trim(), index: index++ });
      continue;
    }

    // Continuation of the previous message.
    if (out.length) {
      const prev = out[out.length - 1];
      prev.text = `${prev.text}\n${line}`.trim();
    } else {
      out.push({ date: null, senderRaw: null, text: line, index: index++ });
    }
  }
  return out;
}

export function parseWhatsAppExport(
  text: string,
  riders: Rider[],
  now: Date = appNow(),
): WhatsAppParseResult {
  const raw = parseLines(text);
  const today = istDateKey(now);
  const rows: WhatsAppRow[] = [];
  let olderSkipped = 0;
  let systemSkipped = 0;

  for (const line of raw) {
    if (!line.senderRaw && isSystemLine(line.text)) {
      systemSkipped++;
      continue;
    }
    const older = Boolean(line.date && istDateKey(line.date) !== today);
    if (older) {
      olderSkipped++;
      continue;
    }
    const rider = matchRider(line.senderRaw, riders);
    const parsed = parseRiderNote(line.text, {
      rider: rider || ({ cityId: 'DEL' } as Rider),
      riderShipmentIds: [],
    });
    const isException =
      parsed.type === 'delay' ||
      parsed.type === 'vehicle_issue' ||
      parsed.type === 'road_blocked' ||
      parsed.type === 'customer_unreachable' ||
      parsed.type === 'address_not_found';

    let ignoredReason: string | undefined;
    if (parsed.type === 'other') ignoredReason = 'not an exception';
    if (parsed.type === 'delivered') ignoredReason = 'delivered (not an exception)';

    rows.push({
      index: line.index,
      date: line.date,
      senderRaw: line.senderRaw,
      riderId: rider?.id || null,
      riderName: rider?.name || null,
      text: line.text,
      isException: Boolean(isException && rider),
      parsed: rider ? parsed : undefined,
      ignoredReason,
      older,
      unknownSender: Boolean(line.senderRaw && !rider),
    });
  }

  // W6: same rider + area + type within 10 minutes is one exception.
  const seen = new Map<string, WhatsAppRow>();
  for (const row of rows) {
    if (!row.isException || !row.parsed || !row.riderId) continue;
    const key = `${row.riderId}|${row.parsed.type}|${row.parsed.area || 'all'}`;
    const prev = seen.get(key);
    if (prev) {
      const prevTime = prev.date?.getTime() ?? now.getTime();
      const thisTime = row.date?.getTime() ?? now.getTime();
      if (Math.abs(thisTime - prevTime) <= 10 * 60_000) {
        row.isException = false;
        row.duplicateOf = prev.index;
        row.ignoredReason = 'duplicate of an earlier line';
        continue;
      }
    }
    seen.set(key, row);
  }

  const exceptions = rows.filter((r) => r.isException);
  const unknownSenders = [...new Set(rows.filter((r) => r.unknownSender).map((r) => r.senderRaw || ''))];
  return {
    rows,
    exceptions,
    ignored: rows.filter((r) => !r.isException).length,
    olderSkipped,
    systemSkipped,
    unknownSenders,
    total: rows.length,
  };
}

export function minutesOfDay(date: Date | null): number | null {
  return date ? istMinutes(date) : null;
}
