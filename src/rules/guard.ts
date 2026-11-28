import type { GuardResult, Lang, TemplateSet } from '../data/types';
import { CITY_DEFS, MONEY_RE, PROMISE_WORDS } from './lexicon';
import { parseTimeMentions } from '../lib/time';

const PLACES = [...new Set(Object.values(CITY_DEFS).flatMap((c) => [c.name, ...c.areas]))].map((p) => p.toLowerCase());

const PLACEHOLDER_RE = /\{(name|id|window)\}/g;
const KNOWN_PLACEHOLDER_RE = /\{(?!name\}|id\}|window\})[a-zA-Z_]+\}/;

function stripPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER_RE, ' ');
}

function scriptRatio(text: string): { dev: number; latin: number; total: number } {
  const dev = (text.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  return { dev, latin, total: dev + latin };
}

export function scriptMatches(text: string, lang: Lang): boolean {
  const { dev, latin, total } = scriptRatio(text);
  if (!total) return true;
  if (lang === 'hi') return dev / total >= 0.25;
  return dev / total <= 0.1 && latin / total >= 0.4;
}

export function hasDigitsOutsidePlaceholders(text: string): boolean {
  const stripped = stripPlaceholders(text)
    .replace(/\b[12]\b/g, ' ') // allowed reply codes
    .replace(/SR-[A-Z]{3}-\d{4}/gi, ' ');
  return /\d/.test(stripped);
}

export interface TemplateGuardOptions {
  requireWindow?: boolean;
}

export function guardTemplate(text: string, lang: Lang, opts: TemplateGuardOptions = {}): GuardResult {
  const reasons: string[] = [];
  if (!text || !text.trim()) reasons.push('empty template');
  if (text.length > 240) reasons.push(`template is ${text.length} chars (max 240)`);
  if (KNOWN_PLACEHOLDER_RE.test(text)) reasons.push('unknown placeholder');
  if (hasDigitsOutsidePlaceholders(text)) reasons.push('invented number outside placeholders');
  if (/\bSR-[A-Z]{3}-\d{4}\b/i.test(stripPlaceholders(text))) reasons.push('invented shipment ID');
  if (PLACES.some((p) => text.toLowerCase().includes(p))) reasons.push('mentions a place');
  if (MONEY_RE.test(stripPlaceholders(text))) reasons.push('mentions money');
  if (PROMISE_WORDS.test(stripPlaceholders(text))) reasons.push('promises refund/compensation/free');
  if (opts.requireWindow && !text.includes('{window}')) reasons.push('missing {window} placeholder');
  if (!scriptMatches(text, lang)) reasons.push(`wrong script for ${lang}`);
  return { ok: reasons.length === 0, reasons };
}

export function guardTemplateSet(set: TemplateSet, opts: TemplateGuardOptions = {}): GuardResult {
  const reasons: string[] = [];
  for (const lang of ['en', 'hi', 'hinglish'] as Lang[]) {
    const text = set[lang];
    if (!text) {
      reasons.push(`${lang} template missing`);
      continue;
    }
    const result = guardTemplate(text, lang, opts);
    if (!result.ok) reasons.push(`${lang}: ${result.reasons.join(', ')}`);
  }
  return { ok: reasons.length === 0, reasons };
}

export interface ReplyFacts {
  shipmentIds: string[];
  windowStartMin?: number;
  windowEndMin?: number;
  lang: Lang;
}

export function guardReply(text: string, facts: ReplyFacts): GuardResult {
  const reasons: string[] = [];
  if (!text || !text.trim()) return { ok: false, reasons: ['empty reply'] };
  if (text.length > 320) reasons.push(`reply is ${text.length} chars (max 320)`);
  if (KNOWN_PLACEHOLDER_RE.test(text) || /\{(name|id|window)\}/.test(text)) {
    reasons.push('unfilled placeholder');
  }

  const ids = [...text.matchAll(/\bSR-[A-Z]{3}-\d{4}\b/gi)].map((m) => m[0].toUpperCase());
  const unknownIds = ids.filter((id) => !facts.shipmentIds.map((x) => x.toUpperCase()).includes(id));
  if (unknownIds.length) reasons.push(`mentions shipment ${unknownIds[0]} not in our records`);

  const withoutIds = text.replace(/\bSR-[A-Z]{3}-\d{4}\b/gi, ' ');
  if (MONEY_RE.test(withoutIds)) reasons.push('mentions money');
  if (PROMISE_WORDS.test(withoutIds)) reasons.push('promises refund/compensation/free');

  const allowed = new Set<number>();
  if (typeof facts.windowStartMin === 'number') allowed.add(facts.windowStartMin);
  if (typeof facts.windowEndMin === 'number') allowed.add(facts.windowEndMin);
  if (allowed.size) {
    const times = parseTimeMentions(withoutIds);
    const bad = times.filter((t) => !allowed.has(t));
    if (bad.length) {
      const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      reasons.push(`mentions time ${fmt(bad[0])} outside our window`);
    }
  }

  if (!scriptMatches(text, facts.lang)) reasons.push(`wrong script for ${facts.lang}`);
  return { ok: reasons.length === 0, reasons };
}
