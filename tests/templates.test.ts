import { describe, expect, it } from 'vitest';
import type { Lang } from '../src/data/types';
import { fromIST, formatWindow, istDateKey } from '../src/lib/time';
import {
  TEMPLATES,
  computeWindow,
  fillTemplate,
  joinIds,
  renderTemplate,
  smsSegments,
  templateKeyForCustomer,
} from '../src/rules/templates';

const LANGS: Lang[] = ['en', 'hi', 'hinglish'];

describe('templates', () => {
  it('every template × language fills cleanly with no placeholders left', () => {
    const facts = { name: 'Aarav', id: 'SR-JPR-0412', window: '4–6 PM' };
    for (const key of Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]) {
      for (const lang of LANGS) {
        const text = renderTemplate(key, lang, facts);
        expect(text, `${key}/${lang}`).not.toMatch(/\{[a-z_]+\}/i);
        expect(text.length).toBeGreaterThan(10);
      }
    }
  });

  it('joins IDs for one, two and many shipments', () => {
    expect(joinIds([])).toBe('');
    expect(joinIds(['SR-JPR-0412'])).toBe('SR-JPR-0412');
    expect(joinIds(['A', 'B'])).toBe('A & B');
    expect(joinIds(['A', 'B', 'C'])).toBe('A, B & C');
  });

  it('maps customer intents to the right template', () => {
    expect(templateKeyForCustomer('where_is_my_order', 'delivered')).toBe('wismo_delivered');
    expect(templateKeyForCustomer('where_is_my_order', 'failed')).toBe('wismo_failed');
    expect(templateKeyForCustomer('where_is_my_order', 'pending')).toBe('wismo_out_for_delivery');
    expect(templateKeyForCustomer('refund')).toBe('needs_human');
    expect(templateKeyForCustomer('change_address')).toBe('needs_human');
    expect(templateKeyForCustomer('reschedule')).toBe('reschedule');
    expect(templateKeyForCustomer('confirm')).toBe('confirm');
    expect(templateKeyForCustomer('other')).toBe('other');
  });

  it('fillTemplate replaces all three placeholders', () => {
    expect(fillTemplate('Hi {name}, {id} at {window}.', { name: 'A', id: 'B', window: 'C' })).toBe(
      'Hi A, B at C.',
    );
  });
});

describe('delivery windows (M5)', () => {
  it('rolls a late window to tomorrow 10 AM–12 PM IST', () => {
    const now = fromIST(2026, 10, 26, 19, 30); // 7:30 PM IST
    const shipment = {
      slotStart: fromIST(2026, 10, 26, 19, 0).toISOString(),
      slotEnd: fromIST(2026, 10, 26, 21, 0).toISOString(),
      eta: fromIST(2026, 10, 26, 19, 45).toISOString(),
    };
    const window = computeWindow(shipment, 180, now, 'en', 'delay');
    expect(window.tomorrow).toBe(true);
    expect(window.startMin).toBe(10 * 60);
    expect(window.endMin).toBe(12 * 60);
    expect(window.label).toContain('tomorrow');
    expect(istDateKey(window.start)).not.toBe(istDateKey(now));
  });

  it('never starts before now + 15 minutes', () => {
    const now = fromIST(2026, 10, 26, 10, 0);
    const shipment = {
      slotStart: fromIST(2026, 10, 26, 9, 0).toISOString(),
      slotEnd: fromIST(2026, 10, 26, 11, 0).toISOString(),
      eta: fromIST(2026, 10, 26, 9, 45).toISOString(),
    };
    const window = computeWindow(shipment, 0, now, 'en', 'delay');
    expect(window.start.getTime()).toBeGreaterThanOrEqual(now.getTime() + 15 * 60_000);
  });

  it('formats English, Hinglish and Hindi windows', () => {
    const start = fromIST(2026, 10, 26, 16, 0);
    const end = fromIST(2026, 10, 26, 18, 0);
    expect(formatWindow(start, end, 'en')).toBe('4–6 PM');
    expect(formatWindow(start, end, 'hinglish')).toBe('4–6 PM');
    expect(formatWindow(start, end, 'hi')).toMatch(/शाम 4–6 बजे/);
    expect(formatWindow(start, end, 'en', true)).toBe('tomorrow 4–6 PM');
  });
});

describe('SMS segment counting (M8)', () => {
  it('counts ASCII at 160 characters per segment', () => {
    expect(smsSegments('a'.repeat(160))).toMatchObject({ segments: 1, unicode: false });
    expect(smsSegments('a'.repeat(161))).toMatchObject({ segments: 2, unicode: false });
  });

  it('counts Unicode (Hindi) at 70 characters per segment', () => {
    const hindi = 'नमस्ते, आपका पार्सल आज शाम तक पहुँच जाएगा। कृपया प्रतीक्षा करें।';
    const result = smsSegments(hindi);
    expect(result.unicode).toBe(true);
    expect(result.perSegment).toBe(70);
    expect(result.segments).toBe(Math.ceil(hindi.length / 70));
  });

  it('never returns zero segments', () => {
    expect(smsSegments('').segments).toBe(1);
  });
});
