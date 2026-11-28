import type {
  CityId,
  Customer,
  CustomerIntent,
  Lang,
  ParsedCustomer,
  ParsedNote,
  Rider,
  RiderNoteType,
  Shipment,
} from '../data/types';
import {
  ABUSE_WORDS,
  AREA_ALIASES,
  CITY_DEFS,
  CONFIRM_WORDS,
  CUSTOMER_INTENTS,
  ENGLISH_MARKERS,
  HINGLISH_MARKERS,
  INJECTION_PATTERNS,
  INTENT_PRIORITY,
  LEGAL_WORDS,
  RIDER_INTENTS,
  RISKY_INTENTS,
} from './lexicon';

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function normalizeText(text: string): string {
  return text
    .replace(/[\u202F\u00A0]/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeAreaKey(text: string): string {
  return normalizeText(text)
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()\[\]'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function areaNoSpace(text: string): string {
  return normalizeAreaKey(text).replace(/\s+/g, '');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

export interface AreaMatch {
  area: string | null;
  cityId: CityId | null;
  mentionedArea: string | null;
  areaUnknown: boolean;
}

function aliasesFor(area: string): string[] {
  return [area, ...(AREA_ALIASES[area] || [])].map(areaNoSpace).filter(Boolean);
}

function matchAreaInCity(text: string, cityId: CityId): { area: string; distance: number } | null {
  const tokens = normalizeAreaKey(text).split(' ').filter(Boolean);
  const textNoSpace = tokens.join('');
  let best: { area: string; distance: number } | null = null;

  for (const area of CITY_DEFS[cityId].areas) {
    for (const key of aliasesFor(area)) {
      if (key.length < 3) continue;
      if (textNoSpace.includes(key)) {
        return { area, distance: 0 };
      }
      for (let n = 1; n <= Math.min(3, tokens.length); n++) {
        for (let i = 0; i + n <= tokens.length; i++) {
          const candidate = tokens.slice(i, i + n).join('');
          const threshold = key.length <= 6 ? 1 : 2;
          const d = levenshtein(candidate, key);
          if (d <= threshold) {
            if (!best || d < best.distance) best = { area, distance: d };
          }
        }
      }
    }
  }
  return best;
}

/**
 * Resolve an area against the rider's own city first, then detect areas that
 * belong to a different city (E6). "Malviya Nagar" deliberately collides in
 * Delhi and Jaipur, so the rider's city always wins.
 */
export function matchArea(text: string, cityId: CityId): AreaMatch {
  const own = matchAreaInCity(text, cityId);
  if (own) {
    return { area: own.area, cityId, mentionedArea: own.area, areaUnknown: false };
  }
  const otherCities = (Object.keys(CITY_DEFS) as CityId[]).filter((c) => c !== cityId);
  for (const other of otherCities) {
    const found = matchAreaInCity(text, other);
    if (found) {
      return { area: null, cityId: null, mentionedArea: found.area, areaUnknown: true };
    }
  }
  return { area: null, cityId: null, mentionedArea: null, areaUnknown: false };
}

const ID_RE = /\bSR\s*[-–]?\s*(DEL|JPR|LKO)\s*[-–]?\s*(\d{1,4})\b/gi;
const LOOSE_ID_RE = /\b(DEL|JPR|LKO)\s*[-–]?\s*(\d{3,4})\b/gi;

export function normalizeShipmentId(city: string, digits: string): string {
  return `SR-${city.toUpperCase()}-${digits.padStart(4, '0')}`;
}

export function extractShipmentIds(text: string, contextIds?: string[]): string[] {
  const found: string[] = [];
  const add = (id: string) => {
    if (!found.includes(id)) found.push(id);
  };

  const cleaned = text.replace(/\b\d{10}\b/g, ' ').replace(/\b(?:\+91[\s-]?)?0?\d{5}\s?\d{5}\b/g, ' ');

  for (const m of cleaned.matchAll(ID_RE)) add(normalizeShipmentId(m[1], m[2]));
  for (const m of cleaned.matchAll(LOOSE_ID_RE)) add(normalizeShipmentId(m[1], m[2]));

  // Bare 3-4 digit number, only when unambiguous in the supplied context.
  if (contextIds && contextIds.length) {
    for (const m of cleaned.matchAll(/\b(\d{3,4})\b/g)) {
      const suffix = m[1].padStart(4, '0');
      const hits = contextIds.filter((id) => id.endsWith(`-${suffix}`));
      if (hits.length === 1) add(hits[0]);
    }
  }

  return found;
}

export function extractPhone(text: string): string | null {
  const compact = text.replace(/[\s().-]/g, '');
  const m = compact.match(/(?:\+?91)?0?([6-9]\d{9})/);
  return m ? `+91${m[1]}` : null;
}

export function detectLanguage(text: string, fallback: Lang = 'hinglish'): Lang {
  const dev = (text.match(/[\u0900-\u097F]/g) || []).length;
  if (dev >= 2) return 'hi';
  const lower = ` ${text.toLowerCase()} `;
  let hinglish = 0;
  let english = 0;
  for (const w of HINGLISH_MARKERS) {
    if (new RegExp(`\\b${w}\\b`, 'i').test(lower)) hinglish++;
  }
  for (const w of ENGLISH_MARKERS) {
    if (new RegExp(`\\b${w}\\b`, 'i').test(lower)) english++;
  }
  if (hinglish === 0 && english === 0) return fallback;
  if (hinglish > english) return 'hinglish';
  if (english > hinglish) return 'en';
  return fallback;
}

const WORD_NUMBERS: Record<string, number> = {
  aadha: 0.5, adha: 0.5, half: 0.5, आधा: 0.5,
  ek: 1, one: 1, एक: 1,
  do: 2, two: 2, दो: 2,
  dedh: 1.5, dedha: 1.5, डेढ़: 1.5,
  teen: 3, three: 3, तीन: 3,
  char: 4, chaar: 4, four: 4, चार: 4,
  paanch: 5, panch: 5, five: 5, पांच: 5, पाँच: 5,
  chhe: 6, chhah: 6, six: 6, छह: 6, छे: 6,
  saat: 7, seven: 7, सात: 7,
  aath: 8, eight: 8, आठ: 8,
  nau: 9, nine: 9, नौ: 9,
  das: 10, ten: 10, दस: 10,
  dhai: 2.5, ढाई: 2.5,
};

const DEV_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

function latinizeDigits(text: string): string {
  return text.replace(/[०-९]/g, (d) => DEV_DIGITS[d] || d);
}

export interface DelayParse {
  minutes: number;
  explicit: boolean;
}

export function parseDelayMinutes(text: string): DelayParse {
  const t = latinizeDigits(normalizeText(text).toLowerCase());

  const wordUnit =
    /(aadha|adha|half|आधा|dedh|dedha|डेढ़|dhai|ढाई|ek|one|एक|do|two|दो|teen|three|तीन|char|chaar|four|चार|paanch|panch|five|पांच|पाँच|chhe|chhah|six|छह|छे|saat|seven|सात|aath|eight|आठ|nau|nine|नौ|das|ten|दस)\s*(?:ghant[ae]|ghanta|hour|hours|hr|hrs|घंटे|घंटा|घंटो)/;
  const wm = t.match(wordUnit);
  if (wm) {
    const value = WORD_NUMBERS[wm[1]] ?? 1;
    return { minutes: Math.round(value * 60), explicit: true };
  }

  const hourRe = /(\d+(?:[.,]\d+)?)\s*(?:ghant[ae]|ghanta|hour|hours|hr|hrs|घंटे|घंटा|घंटो)/;
  const hm = t.match(hourRe);
  if (hm) {
    const value = Number(hm[1].replace(',', '.'));
    if (Number.isFinite(value)) return { minutes: Math.round(value * 60), explicit: true };
  }

  const minuteRe = /(\d+)\s*(?:min|mins|minute|minutes|मिनट)/;
  const mm = t.match(minuteRe);
  if (mm) return { minutes: Number(mm[1]), explicit: true };

  // Compact SMS forms: "60m", "2h".
  const compactHour = t.match(/(\d+(?:[.,]\d+)?)\s*h\b/);
  if (compactHour) {
    const value = Number(compactHour[1].replace(',', '.'));
    if (Number.isFinite(value)) return { minutes: Math.round(value * 60), explicit: true };
  }
  const compactMinute = t.match(/(\d+)\s*m\b/);
  if (compactMinute) return { minutes: Number(compactMinute[1]), explicit: true };

  if (/thodi\s*der|thoda\s*time|थोड़ी\s*देर|थोड़ा\s*समय/.test(t)) return { minutes: 30, explicit: true };

  return { minutes: 60, explicit: false };
}

export function clampDelay(minutes: number): { minutes: number; clamped: boolean } {
  if (!Number.isFinite(minutes)) return { minutes: 60, clamped: false };
  const rounded = Math.round(minutes);
  if (rounded < 5) return { minutes: 5, clamped: true };
  if (rounded > 480) return { minutes: 480, clamped: true };
  return { minutes: rounded, clamped: false };
}

function hasAny(text: string, words: string[]): string[] {
  const lower = ` ${normalizeText(text).toLowerCase()} `;
  const hits: string[] = [];
  for (const w of words) {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = /^[\u0900-\u097F]/.test(w)
      ? new RegExp(escaped, 'i')
      : new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (re.test(lower)) hits.push(w);
  }
  return hits;
}

export function isEmojiOnly(text: string): boolean {
  const stripped = text.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\s\p{P}\p{S}]/gu, '');
  return stripped.trim().length === 0;
}

function riderIntent(text: string): { type: RiderNoteType; hits: string[] } {
  const order: Exclude<RiderNoteType, 'other'>[] = [
    'vehicle_issue',
    'road_blocked',
    'customer_unreachable',
    'address_not_found',
    'delivered',
    'delay',
  ];
  for (const type of order) {
    const hits = hasAny(text, RIDER_INTENTS[type]);
    if (hits.length) return { type, hits };
  }
  return { type: 'other', hits: [] };
}

export interface RiderParseContext {
  rider: Rider;
  /** Shipment IDs belonging to this rider, used to resolve bare numbers. */
  riderShipmentIds?: string[];
}

export function parseRiderNote(rawText: string, ctx: RiderParseContext): ParsedNote {
  const text = normalizeText(rawText).slice(0, 1000);
  const lang = detectLanguage(text, 'hinglish');
  const defaultsUsed: string[] = [];

  if (!text || isEmojiOnly(text)) {
    return {
      type: 'other',
      delayMin: 0,
      area: null,
      areaCityId: null,
      mentionedArea: null,
      areaUnknown: false,
      shipmentIds: [],
      reason: 'Empty or emoji-only note',
      lang,
      defaultsUsed: ['ignored empty note'],
      needsHuman: false,
      confidence: 0,
    };
  }

  const { type, hits } = riderIntent(text);
  const areaMatch = matchArea(text, ctx.rider.cityId);
  const shipmentIds = extractShipmentIds(text, ctx.riderShipmentIds);

  let delayMin = 0;
  let needsHuman = false;
  if (type !== 'other' && type !== 'delivered') {
    const parsed = parseDelayMinutes(text);
    const clamped = clampDelay(parsed.minutes);
    delayMin = clamped.minutes;
    if (!parsed.explicit) defaultsUsed.push('delay defaulted to 60 min');
    if (clamped.clamped) {
      defaultsUsed.push('delay clamped to 5–480 min');
      needsHuman = true;
    }
  }
  if (areaMatch.areaUnknown) {
    defaultsUsed.push(`area "${areaMatch.mentionedArea}" is outside ${ctx.rider.cityId}`);
    needsHuman = true;
  }
  if (!areaMatch.area && !areaMatch.areaUnknown) {
    defaultsUsed.push('No area mentioned, so using all pending stops');
  }

  let reason = '';
  if (type === 'delay') reason = `Delay${hits[0] ? `: ${hits[0]}` : ''}`;
  else if (type === 'vehicle_issue') reason = 'Vehicle issue';
  else if (type === 'road_blocked') reason = 'Road blocked';
  else if (type === 'customer_unreachable') reason = 'Customer unreachable';
  else if (type === 'address_not_found') reason = 'Address not found';
  else if (type === 'delivered') reason = 'Delivered';
  else reason = 'Unrecognised note';

  let confidence = 0.9;
  if (type === 'other') confidence = 0.2;
  if (areaMatch.areaUnknown) confidence -= 0.2;
  if (!areaMatch.area && !areaMatch.areaUnknown && !shipmentIds.length) confidence -= 0.1;
  if (type !== 'other' && type !== 'delivered' && !parseDelayMinutes(text).explicit) confidence -= 0.05;
  confidence = Math.max(0.05, Math.min(0.99, confidence));

  return {
    type,
    delayMin,
    area: areaMatch.area,
    areaCityId: areaMatch.cityId,
    mentionedArea: areaMatch.mentionedArea,
    areaUnknown: areaMatch.areaUnknown,
    shipmentIds,
    reason,
    lang,
    defaultsUsed,
    needsHuman,
    confidence,
  };
}

export interface CustomerParseContext {
  customer?: Customer | null;
  shipments?: Shipment[];
  confirmationPending?: boolean;
}

function customerIntents(text: string): CustomerIntent[] {
  const found: CustomerIntent[] = [];
  for (const [intent, words] of Object.entries(CUSTOMER_INTENTS) as [CustomerIntent, string[]][]) {
    if (hasAny(text, words).length) found.push(intent);
  }
  return found;
}

export function parseCustomerMessage(rawText: string, ctx: CustomerParseContext = {}): ParsedCustomer {
  const text = normalizeText(rawText).slice(0, 1000);
  const fallback = ctx.customer?.lang || 'hinglish';
  const lang = detectLanguage(text, fallback);
  const shipmentIds = extractShipmentIds(
    text,
    ctx.shipments?.map((s) => s.id),
  );
  const phone = extractPhone(text);

  if (!text || isEmojiOnly(text)) {
    return {
      intent: 'other',
      lang,
      shipmentIds,
      phone,
      needsHuman: false,
      reasons: ['Empty or emoji-only message ignored'],
      sentiment: 'neutral',
      confidence: 0,
      intents: [],
    };
  }

  const reasons: string[] = [];
  const intents = customerIntents(text);
  const normalized = text.toLowerCase().replace(/[.!?]+$/g, '').trim();
  const confirmationPending = Boolean(ctx.confirmationPending);

  const exactlyConfirm =
    CONFIRM_WORDS.includes(normalized) || /^(1|haan|yes|ok|theek hai|ठीक है)$/i.test(normalized);
  if (exactlyConfirm) {
    if (confirmationPending) {
      intents.unshift('confirm');
    } else {
      intents.push('other');
      reasons.push('Bare "1"/confirmation with nothing pending — sent to a human');
    }
  }

  const exactlyReschedule = /^(2|reply 2|do|दो)$/i.test(normalized) || normalized === '2';
  if (exactlyReschedule) {
    intents.unshift('reschedule');
  }

  // "Delivered" + "not received" is a complaint, not a WISMO.
  const deliveredShipment = ctx.shipments?.some((s) => s.status === 'delivered');
  if (
    deliveredShipment &&
    /not received|didn'?t receive|did not receive|never received|nahi mila|नहीं मिला|aaya hi nahi|आया ही नहीं/i.test(
      text,
    )
  ) {
    intents.unshift('complaint_rider');
    reasons.push('Shipment is marked delivered but the customer says it was not received');
  }

  if (INJECTION_PATTERNS.some((re) => re.test(text))) {
    reasons.push('Possible instruction injection — treated as data, not instructions');
    if (!intents.length) intents.push('other');
  }
  if (ABUSE_WORDS.test(text) || LEGAL_WORDS.test(text)) {
    reasons.push('Abusive or legal-sounding message — needs a human');
  }

  const letters = text.replace(/[^A-Za-z]/g, '');
  const uppercaseRatio = letters.length ? (text.replace(/[^A-Z]/g, '').length / letters.length) : 0;
  const sentiment: 'neutral' | 'angry' =
    uppercaseRatio > 0.7 && letters.length > 10 ? 'angry' : /!{2,}/.test(text) ? 'angry' : 'neutral';

  let intent: CustomerIntent = 'other';
  for (const candidate of INTENT_PRIORITY) {
    if (intents.includes(candidate)) {
      intent = candidate;
      break;
    }
  }
  if (intent === 'other' && intents.length > 0 && intents.every((i) => i === 'other')) intent = 'other';

  const hasKnownContext = Boolean(ctx.customer) || shipmentIds.length > 0 || Boolean(phone);
  let needsHuman =
    RISKY_INTENTS.includes(intent) ||
    reasons.length > 0 ||
    sentiment === 'angry' ||
    !hasKnownContext;

  if (intent === 'other' && !hasKnownContext) {
    reasons.push('No customer, phone or shipment ID found');
  }
  if (intent === 'other' && hasKnownContext && !reasons.length) {
    // A human can triage an unrecognised but identifiable message.
    needsHuman = true;
    reasons.push('Intent not recognised with confidence');
  }

  if (intent === 'change_address') {
    reasons.push('Address changes always go to a human');
  }
  if (intent === 'cancel') {
    reasons.push('Cancellations always go to a human');
  }

  let confidence = intent === 'other' ? 0.3 : 0.9;
  if (intents.length > 1) confidence -= 0.05;
  if (!shipmentIds.length && !phone) confidence -= 0.1;
  if (reasons.some((r) => r.includes('injection'))) confidence -= 0.15;
  confidence = Math.max(0.05, Math.min(0.99, confidence));
  if (confidence < 0.6) needsHuman = true;

  return {
    intent,
    lang,
    shipmentIds,
    phone,
    needsHuman,
    reasons,
    sentiment,
    confidence,
    intents,
  };
}
